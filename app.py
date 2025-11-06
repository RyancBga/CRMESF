import json
import time
import pandas as pd
from io import StringIO
from flask import Flask, request, jsonify, send_from_directory, Response
from flask_cors import CORS

# Inicializa o servidor Flask
app = Flask(__name__)
# Permite que o front-end (HTML) se comunique com este back-end
CORS(app)

DB_FILE = 'db.json'

# --- DADOS DE USUÁRIO PARA LOGIN ---
USUARIOS_MOCK = {
    "lideresf@gmail.com": {
        "password": "12345",
        "role": "lider"
    },
    "voluntarioesf@gmail.com": {
        "password": "12345",
        "role": "voluntario"
    }
}

def tentar_converter_valor(valor_str):
    """Tenta converter uma string de valor (ex: "R$ 1.500,00" ou "8,5") para float."""
    if isinstance(valor_str, (int, float)):
        return float(valor_str)
    if not isinstance(valor_str, str):
        raise ValueError("Valor não é uma string")
    valor_limpo = valor_str.replace('R$', '').replace('.', '').replace(',', '.').strip()
    if not valor_limpo:
        raise ValueError("Valor vazio")
    return float(valor_limpo)

def migrar_banco_indicadores():
    """
    Lê o DB, remove indicadores com 'valor' não numérico,
    e ADICIONA o campo 'meta' se ele não existir.
    """
    print("Iniciando verificação e migração do banco de dados de indicadores...")
    db = ler_banco(primeira_leitura=True) # Evita loop infinito
    indicadores = db.get('indicadores', [])
    
    indicadores_validos = []
    indicadores_removidos_count = 0
    metas_adicionadas_count = 0
    modificado = False
    
    for ind in indicadores:
        valor_original = ind.get('valor')
        meta_original = ind.get('meta')
        
        try:
            # 1. Valida e converte o 'valor'
            valor_numerico = tentar_converter_valor(valor_original)
            if ind['valor'] != valor_numerico:
                ind['valor'] = valor_numerico 
                modificado = True
            
            # 2. Valida ou cria a 'meta'
            try:
                # Tenta converter a meta existente
                ind['meta'] = tentar_converter_valor(meta_original)
            except (ValueError, TypeError):
                # Se a meta não existir ou for inválida, cria uma nova
                ind['meta'] = round(valor_numerico * 1.2, 2) # Define meta como 20% acima do valor
                metas_adicionadas_count += 1
                modificado = True
                
            indicadores_validos.append(ind)
            
        except (ValueError, TypeError):
            # Se o 'valor' principal for inválido, remove o indicador
            print(f"  [REMOVIDO] Indicador inválido: Projeto='{ind.get('projeto')}', Valor='{valor_original}'")
            indicadores_removidos_count += 1
            modificado = True
            
    if modificado:
        db['indicadores'] = indicadores_validos
        salvar_banco(db)
        print("Migração concluída.")
        if indicadores_removidos_count > 0:
            print(f"  - {indicadores_removidos_count} indicador(es) inválido(s) removido(s).")
        if metas_adicionadas_count > 0:
             print(f"  - {metas_adicionadas_count} meta(s) padrão(ões) adicionada(s).")
    else:
        print("Nenhum indicador inválido ou sem meta. Banco de dados está atualizado.")


def ler_banco(primeira_leitura=False):
    """Lê todos os dados do nosso "banco de dados" JSON."""
    try:
        with open(DB_FILE, 'r', encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        # Se o arquivo não existir, cria uma estrutura base
        base_db = {"colaboradores": [], "parceiros": [], "projetos": [], "indicadores": []}
        if not primeira_leitura:
            salvar_banco(base_db)
        return base_db

def salvar_banco(dados):
    """Salva todos os dados no nosso "banco de dados" JSON."""
    with open(DB_FILE, 'w', encoding='utf-8') as f:
        json.dump(dados, f, indent=4, ensure_ascii=False)

def get_novo_id():
    """Gera um ID único baseado no timestamp."""
    return int(time.time() * 1000)

# --- Rotas de Servir Arquivos Estáticos ---
@app.route('/')
def index():
    # Rota principal que serve o index.html
    return send_from_directory('.', 'index.html')

# --- CORREÇÃO AQUI ---
# Esta nova rota captura requisições para 'style.css' e 'app.js'
@app.route('/<path:filename>')
def serve_static(filename):
    # Envia o arquivo solicitado (ex: 'app.js' ou 'style.css')
    return send_from_directory('.', filename)
# --- FIM DA CORREÇÃO ---


# --- Funções Auxiliares CRUD ---
def update_item_in_list(items, id, updated_data):
    for i, item in enumerate(items):
        if item.get('id') == id:
            updated_data['id'] = id 
            items[i] = updated_data
            return True
    return False
    
# --- ROTA DE LOGIN ---
@app.route('/login', methods=['POST'])
def login():
    data = request.json
    email = data.get('email')
    password = data.get('password')
    user = USUARIOS_MOCK.get(email)
    
    if user and user['password'] == password:
        return jsonify({"status": "sucesso", "role": user['role']}), 200
    else:
        return jsonify({"erro": "Email ou senha inválidos"}), 401

# --- API: COLABORADORES ---
def get_colaboradores_filtrados(args):
    db = ler_banco()
    colaboradores = db.get('colaboradores', [])
    cargo = args.get('cargo')
    projeto = args.get('projeto')
    setor = args.get('setor')
    ano = args.get('ano')
    if cargo: colaboradores = [c for c in colaboradores if c.get('cargo') == cargo]
    if projeto: colaboradores = [c for c in colaboradores if c.get('projeto') == projeto]
    if setor: colaboradores = [c for c in colaboradores if c.get('setor') == setor]
    if ano: colaboradores = [c for c in colaboradores if c.get('admissao', '').startswith(ano)]
    return colaboradores

@app.route('/colaboradores', methods=['GET'])
def get_colaboradores():
    colaboradores = get_colaboradores_filtrados(request.args)
    return jsonify(colaboradores)

@app.route('/colaboradores', methods=['POST'])
def add_colaborador():
    novo = request.json
    novo['id'] = get_novo_id() 
    db = ler_banco()
    db['colaboradores'].append(novo)
    salvar_banco(db)
    return jsonify({"status": "sucesso", "colaborador": novo}), 201

@app.route('/colaboradores/<int:id>', methods=['PUT'])
def update_colaborador(id):
    updated_data = request.json
    db = ler_banco()
    if update_item_in_list(db['colaboradores'], id, updated_data):
        salvar_banco(db)
        return jsonify({"status": "sucesso", "colaborador": updated_data}), 200
    return jsonify({"erro": "Colaborador não encontrado"}), 404

@app.route('/colaboradores/<int:id>', methods=['DELETE'])
def delete_colaborador(id):
    db = ler_banco()
    original_len = len(db['colaboradores'])
    db['colaboradores'] = [c for c in db['colaboradores'] if c.get('id') != id]
    if len(db['colaboradores']) < original_len:
        salvar_banco(db)
        return jsonify({"status": "sucesso"}), 200
    return jsonify({"erro": "Colaborador não encontrado"}), 404

# --- API: PARCEIROS ---
def get_parceiros_filtrados(args):
    db = ler_banco()
    parceiros = db.get('parceiros', [])
    tipo = args.get('tipo')
    status = args.get('status')
    if tipo: parceiros = [p for p in parceiros if p.get('tipo') == tipo]
    if status: parceiros = [p for p in parceiros if p.get('status') == status]
    return parceiros
    
@app.route('/parceiros', methods=['GET'])
def get_parceiros():
    parceiros = get_parceiros_filtrados(request.args)
    return jsonify(parceiros)

@app.route('/parceiros', methods=['POST'])
def add_parceiro():
    novo = request.json
    novo['id'] = get_novo_id()
    db = ler_banco()
    db['parceiros'].append(novo)
    salvar_banco(db)
    return jsonify({"status": "sucesso", "parceiro": novo}), 201

@app.route('/parceiros/<int:id>', methods=['PUT'])
def update_parceiro(id):
    updated_data = request.json
    db = ler_banco()
    if update_item_in_list(db['parceiros'], id, updated_data):
        salvar_banco(db)
        return jsonify({"status": "sucesso", "parceiro": updated_data}), 200
    return jsonify({"erro": "Parceiro não encontrado"}), 404

@app.route('/parceiros/<int:id>', methods=['DELETE'])
def delete_parceiro(id):
    db = ler_banco()
    original_len = len(db['parceiros'])
    db['parceiros'] = [p for p in db['parceiros'] if p.get('id') != id]
    if len(db['parceiros']) < original_len:
        salvar_banco(db)
        return jsonify({"status": "sucesso"}), 200
    return jsonify({"erro": "Parceiro não encontrado"}), 404

# --- API: PROJETOS ---
def get_projetos_filtrados(args):
    db = ler_banco()
    projetos = db.get('projetos', [])
    periodo = args.get('periodo')
    projeto = args.get('projeto') 
    if periodo: projetos = [p for p in projetos if p.get('periodo') == periodo]
    if projeto: projetos = [p for p in projetos if p.get('nome') == projeto]
    return projetos
    
@app.route('/projetos', methods=['GET'])
def get_projetos():
    projetos = get_projetos_filtrados(request.args)
    return jsonify(projetos)

@app.route('/projetos', methods=['POST'])
def add_projeto():
    novo = request.json
    novo['id'] = get_novo_id()
    db = ler_banco()
    db['projetos'].append(novo)
    salvar_banco(db)
    return jsonify({"status": "sucesso", "projeto": novo}), 201

@app.route('/projetos/<int:id>', methods=['PUT'])
def update_projeto(id):
    updated_data = request.json
    db = ler_banco()
    if update_item_in_list(db['projetos'], id, updated_data):
        salvar_banco(db)
        return jsonify({"status": "sucesso", "projeto": updated_data}), 200
    return jsonify({"erro": "Projeto não encontrado"}), 404

@app.route('/projetos/<int:id>', methods=['DELETE'])
def delete_projeto(id):
    db = ler_banco()
    original_len = len(db['projetos'])
    db['projetos'] = [p for p in db['projetos'] if p.get('id') != id]
    if len(db['projetos']) < original_len:
        salvar_banco(db)
        return jsonify({"status": "sucesso"}), 200
    return jsonify({"erro": "Projeto não encontrado"}), 404

# --- API: INDICADORES ---
def get_indicadores_filtrados(args):
    db = ler_banco()
    indicadores = db.get('indicadores', [])
    projeto = args.get('projeto')
    periodo = args.get('periodo') 
    if projeto: indicadores = [i for i in indicadores if i.get('projeto') == projeto]
    if periodo: indicadores = [i for i in indicadores if i.get('periodo') == periodo]
    return indicadores
    
@app.route('/indicadores', methods=['GET'])
def get_indicadores():
    indicadores = get_indicadores_filtrados(request.args)
    return jsonify(indicadores)

@app.route('/indicadores', methods=['POST'])
def add_indicador():
    novo = request.json
    try:
        novo['valor'] = float(novo['valor'])
        novo['meta'] = float(novo['meta'])
    except (ValueError, TypeError, KeyError):
        return jsonify({"erro": "Valor e Meta são obrigatórios e devem ser números"}), 400
    novo['id'] = get_novo_id()
    db = ler_banco()
    db['indicadores'].append(novo)
    salvar_banco(db)
    return jsonify({"status": "sucesso", "indicador": novo}), 201

@app.route('/indicadores/<int:id>', methods=['PUT'])
def update_indicador(id):
    updated_data = request.json
    try:
        updated_data['valor'] = float(updated_data['valor'])
        updated_data['meta'] = float(updated_data['meta'])
    except (ValueError, TypeError, KeyError):
        return jsonify({"erro": "Valor e Meta são obrigatórios e devem ser números"}), 400
        
    db = ler_banco()
    if update_item_in_list(db['indicadores'], id, updated_data):
        salvar_banco(db)
        return jsonify({"status": "sucesso", "indicador": updated_data}), 200
    return jsonify({"erro": "Indicador não encontrado"}), 404

@app.route('/indicadores/<int:id>', methods=['DELETE'])
def delete_indicador(id):
    db = ler_banco()
    original_len = len(db['indicadores'])
    db['indicadores'] = [i for i in db['indicadores'] if i.get('id') != id]
    if len(db['indicadores']) < original_len:
        salvar_banco(db)
        return jsonify({"status": "sucesso"}), 200
    return jsonify({"erro": "Indicador não encontrado"}), 404

# --- ROTAS DE EXPORTAÇÃO ---
def criar_csv_response(data, filename):
    """Cria uma resposta CSV a partir de uma lista de dicionários."""
    if not data:
        return Response("Nenhum dado para exportar", mimetype="text/plain")
        
    df = pd.DataFrame(data)
    if 'id' in df.columns:
        df = df.drop(columns=['id'])
        
    output = StringIO()
    df.to_csv(output, index=False, encoding='utf-8-sig')
    csv_data = output.getvalue()
    
    return Response(
        csv_data,
        mimetype="text/csv",
        headers={"Content-disposition": f"attachment; filename={filename}"}
    )

@app.route('/export/colaboradores.csv')
def export_colaboradores():
    data = get_colaboradores_filtrados(request.args)
    return criar_csv_response(data, "colaboradores.csv")

@app.route('/export/parceiros.csv')
def export_parceiros():
    data = get_parceiros_filtrados(request.args)
    return criar_csv_response(data, "parceiros.csv")

@app.route('/export/projetos.csv')
def export_projetos():
    data = get_projetos_filtrados(request.args)
    return criar_csv_response(data, "projetos.csv")

@app.route('/export/indicadores.csv')
def export_indicadores():
    data = get_indicadores_filtrados(request.args)
    return criar_csv_response(data, "indicadores.csv")


# --- Inicia o servidor ---
if __name__ == '__main__':
    # Executa a migração do DB na inicialização
    migrar_banco_indicadores() 
    app.run(debug=True, port=5000)