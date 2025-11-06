// URL do nosso servidor back-end (Python)
const API_URL = 'http://127.0.0.1:5000';
// Objeto global para armazenar instâncias de gráficos e destruí-las
let chartInstances = {};
// Cache global para a lista de projetos (usado na edição in-line)
let todosProjetosCache = [];
// Guarda o HTML original da linha sendo editada para o cancelamento (genérico)
let linhaOriginalHTML = null; 
// Armazena o nível de acesso do usuário logado
let currentUserRole = null;

// Nomes exatos dos indicadores para evitar erros de digitação
const tiposDeIndicador = {
    ENGAGEMENT: "Engajamento (Nº de inscritos, participantes)",
    COST: "Custos (R$)",
    IMPACT: "Impacto Social (Nº de beneficiários diretos)",
    FEEDBACK: "Avaliação (Nota média de feedback)"
};

// Cores dos gráficos
const COR_VALOR_REAL = 'rgba(52, 152, 219, 0.7)';
const COR_META = 'rgba(231, 76, 60, 0.7)';
const CORES_PIZZA = [
    'rgba(26, 188, 156, 0.7)', 'rgba(46, 204, 113, 0.7)',
    'rgba(52, 152, 219, 0.7)', 'rgba(155, 89, 182, 0.7)',
    'rgba(52, 73, 94, 0.7)', 'rgba(241, 196, 15, 0.7)',
    'rgba(230, 126, 34, 0.7)', 'rgba(231, 76, 60, 0.7)'
];


// =============================================
// FUNÇÕES DE LOGIN / LOGOUT E ACESSO
// =============================================

/**
 * Lida com o envio do formulário de login.
 */
async function handleLogin(event) {
    event.preventDefault();
    const email = document.getElementById('email').value;
    const password = document.getElementById('password').value;
    const errorElement = document.getElementById('login-error');

    try {
        const response = await fetch(`${API_URL}/login`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        if (response.ok) {
            const data = await response.json();
            iniciarSessao(data.role);
        } else {
            errorElement.textContent = "Email ou senha inválidos.";
            errorElement.style.display = 'block';
        }
    } catch (error) {
        console.error("Erro ao tentar logar:", error);
        errorElement.textContent = "Erro de conexão com o servidor.";
        errorElement.style.display = 'block';
    }
}

/**
 * Lida com o clique no botão de Sair.
 */
function handleLogout() {
    sessionStorage.removeItem('userRole');
    currentUserRole = null;
    document.body.className = ''; // Limpa a classe de função do body
    
    document.getElementById('crm-app').style.display = 'none';
    document.getElementById('login-page').style.display = 'flex';
    
    // Limpa dados para evitar que voluntário veja cache de líder
    limparTodosOsDados();
}

/**
 * Configura a interface e inicia a aplicação após o login.
 */
function iniciarSessao(role) {
    currentUserRole = role;
    sessionStorage.setItem('userRole', role); // Salva na sessão
    
    // Adiciona a classe de função ao body para controle CSS
    document.body.className = `role-${role}`;
    
    // Esconde login, mostra app
    document.getElementById('login-page').style.display = 'none';
    document.getElementById('crm-app').style.display = 'flex';
    
    // Carrega todos os dados da aplicação
    carregarTodosOsDados();
}

/**
 * Limpa o conteúdo de todas as tabelas e gráficos.
 */
function limparTodosOsDados() {
    // Limpa tabelas
    const tbodies = document.querySelectorAll('tbody');
    tbodies.forEach(tbody => tbody.innerHTML = '');
    
    // Limpa containers dinâmicos
    const indContainer = document.getElementById('indicadores-por-projeto-container');
    if (indContainer) indContainer.innerHTML = '';
    
    // Destrói gráficos
    Object.keys(chartInstances).forEach(destruirGrafico);
    
    // Limpa selects (exceto o primeiro item placeholder)
    const selects = document.querySelectorAll('select');
    selects.forEach(sel => {
        const placeholder = sel.querySelector('option[value=""]') || sel.querySelector('option[disabled]');
        sel.innerHTML = '';
        if(placeholder) sel.appendChild(placeholder);
    });
}

/**
 * Carrega todos os dados (chamada após login).
 */
async function carregarTodosOsDados() {
    carregarDashboardCards();
    carregarColaboradores();
    carregarParceiros();
    
    await carregarProjetos(); 
    await carregarIndicadores(); // Também popula filtro de período do dashboard
    
    // Ajusta o filtro do Dashboard para o primeiro projeto
    const filtroDashProjeto = document.getElementById('filtro-dash-projeto');
    if (filtroDashProjeto.options.length > 0) {
         filtroDashProjeto.selectedIndex = 0; 
    }
    await atualizarDashboardCharts(); // Carrega gráficos de barras/pizza
    
    // Ajusta filtro de período para o primeiro
     const filtroDashPeriodo = document.getElementById('filtro-dash-periodo');
    if (filtroDashPeriodo.options.length > 1) { // >1 para ignorar o "Selecione"
         filtroDashPeriodo.selectedIndex = 1; 
    }
    await atualizarChartPeriodo(); // Carrega gráfico de período
    
    // Pré-filtra a aba Projetos para "2025/2"
    const filtroPeriodoProj = document.getElementById('filtro-proj-periodo');
    if (Array.from(filtroPeriodoProj.options).some(opt => opt.value === '2025/2')) {
        filtroPeriodoProj.value = '2025/2';
        filtrarProjetos();
    }
}


// =============================================
// FUNÇÕES GERAIS DA INTERFACE
// =============================================

function showPage(pageId, clickedLink) {
    document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
    document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
    document.getElementById(pageId).classList.add('active');
    clickedLink.classList.add('active');
}

function toggleForm(formId) {
    const form = document.getElementById(formId);
    form.style.display = (form.style.display === 'none' || form.style.display === '') ? 'block' : 'none';
}

function toggleTabelaIndicador(tabelaId, iconElement) {
    const tabela = document.getElementById(tabelaId);
    if (tabela) {
        if (tabela.style.display === 'none' || tabela.style.display === '') {
            tabela.style.display = 'table'; 
            iconElement.textContent = '−'; 
        } else {
            tabela.style.display = 'none'; 
            iconElement.textContent = '+'; 
        }
    }
}

function cancelarEdicao(formId) {
    const form = document.getElementById(formId);
    const idInput = form.querySelector('input[type="hidden"]');
     if (idInput) idInput.value = '';
    form.reset(); 
    toggleForm(formId); 
}

function prepararNovo(formId) {
     const form = document.getElementById(formId);
     const idInput = form.querySelector('input[type="hidden"]');
     const titulo = document.getElementById(`${formId}-titulo`);
     
     if (idInput) idInput.value = ''; 
     form.reset(); 
     
     if(titulo) {
         if (formId === 'form-colaborador') titulo.textContent = 'Cadastrar Novo Colaborador';
         else if (formId === 'form-parceiro') titulo.textContent = 'Cadastrar Instituição Parceira';
         else if (formId === 'form-projeto') titulo.textContent = 'Cadastrar Projeto/Evento';
         else if (formId === 'form-indicador') titulo.textContent = 'Registrar Indicador';
     }
     
     if (form.style.display === 'none' || form.style.display === '') {
        toggleForm(formId); 
     }
     form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}


function construirQueryString(params) {
    const queryString = Object.keys(params)
        .filter(key => params[key] !== null && params[key] !== undefined && params[key] !== '')
        .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
        .join('&');
    return queryString ? `?${queryString}` : '';
}

function popularSelect(selectId, opcoes, removerPrimeiraOpcao = false) {
    const select = document.getElementById(selectId);
    if (!select) return; 
    
    const placeholder = !removerPrimeiraOpcao ? (select.querySelector('option[value=""]') || select.querySelector('option[disabled]')) : null; 
    
    select.innerHTML = ''; 
    if (placeholder) {
        select.appendChild(placeholder); 
    }
    
    const opcoesUnicas = [...new Set(opcoes)].filter(Boolean); 
    opcoesUnicas.sort().forEach(opcao => {
        const option = document.createElement('option');
        option.value = opcao;
        option.textContent = opcao;
        select.appendChild(option);
    });
}

async function carregarDashboardCards() {
    try {
        const [respColab, respProj, respParc, respInd] = await Promise.all([
            fetch(`${API_URL}/colaboradores`),
            fetch(`${API_URL}/projetos`),
            fetch(`${API_URL}/parceiros`),
            fetch(`${API_URL}/indicadores`)
        ]);
        
        const colab = await respColab.json();
        const proj = await respProj.json();
        const parc = await respParc.json();
        const ind = await respInd.json();

        document.getElementById('card-voluntarios-valor').textContent = colab.length;
        document.getElementById('card-projetos-valor').textContent = proj.length;
        document.getElementById('card-parceiros-valor').textContent = parc.length;
        document.getElementById('card-indicadores-valor').textContent = ind.length;
    } catch (error) {
        console.error('Erro ao carregar cards do dashboard:', error);
    }
}

// =============================================
// FUNÇÕES DOS GRÁFICOS (DASHBOARD)
// =============================================

function destruirGrafico(chartId) {
    if (chartInstances[chartId]) {
        chartInstances[chartId].destroy();
        delete chartInstances[chartId];
    }
}

/**
 * Desenha um gráfico de barras AGRUPADO (Valor vs Meta).
 */
function desenharGraficoBarrasAgrupado(canvasId, labels, dataValores, dataMetas) {
    destruirGrafico(canvasId); 
    const ctx = document.getElementById(canvasId).getContext('2d');
    
    const numericValores = dataValores.map(val => parseFloat(val) || 0);
    const numericMetas = dataMetas.map(val => parseFloat(val) || 0);
    
    chartInstances[canvasId] = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels, // Períodos
            datasets: [
                {
                    label: 'Valor Real',
                    data: numericValores, 
                    backgroundColor: COR_VALOR_REAL,
                },
                {
                    label: 'Meta',
                    data: numericMetas,
                    backgroundColor: COR_META,
                }
            ]
        },
        options: {
            responsive: true,
            scales: { y: { beginAtZero: true } },
            plugins: { 
                legend: { display: true },
                datalabels: { display: false } // Desliga labels de % para barras
            } 
        }
    });
}

/**
 * Desenha um gráfico de Pizza com porcentagens.
 */
 function desenharGraficoPizza(canvasId, labels, data) {
    destruirGrafico(canvasId); 
    const ctx = document.getElementById(canvasId).getContext('2d');
    
    const numericData = data.map(val => parseFloat(val) || 0);
    const totalSum = numericData.reduce((a, b) => a + b, 0);
    
    chartInstances[canvasId] = new Chart(ctx, {
        type: 'pie',
        data: {
            labels: labels, // Períodos
            datasets: [{
                label: 'Valor Real',
                data: numericData, // Valores
                backgroundColor: CORES_PIZZA,
            }]
        },
        options: {
            responsive: true,
            plugins: { 
                legend: { display: true, position: 'top' },
                // Configuração do plugin de labels
                datalabels: {
                    formatter: (value, ctx) => {
                        if (totalSum === 0) return '0%';
                        const percentage = (value * 100 / totalSum).toFixed(1) + '%';
                        return percentage;
                    },
                    color: '#fff',
                    font: {
                        weight: 'bold'
                    }
                }
            }
        },
        plugins: [ChartDataLabels] // Registra o plugin no gráfico
    });
 }

/**
 * Atualiza os 4 gráficos de barras (agora agrupados) e os 4 de pizza.
 */
async function atualizarDashboardCharts() {
    try {
        const selectedProject = document.getElementById('filtro-dash-projeto').value;
        const placeholder = ['Nenhum projeto selecionado'];
        
        if (!selectedProject) {
             desenharGraficoBarrasAgrupado('chartEngajamento', placeholder, [0], [0]);
             desenharGraficoBarrasAgrupado('chartCustos', placeholder, [0], [0]);
             desenharGraficoBarrasAgrupado('chartImpacto', placeholder, [0], [0]);
             desenharGraficoBarrasAgrupado('chartAvaliacao', placeholder, [0], [0]);
             desenharGraficoPizza('chartPieEngajamento', placeholder, [0]);
             desenharGraficoPizza('chartPieCustos', placeholder, [0]);
             desenharGraficoPizza('chartPieImpacto', placeholder, [0]);
             desenharGraficoPizza('chartPieAvaliacao', placeholder, [0]);
            return;
        }

        const response = await fetch(`${API_URL}/indicadores`);
        let todosIndicadores = await response.json();
        let indicadoresFiltrados = todosIndicadores.filter(ind => ind.projeto === selectedProject);

         if (indicadoresFiltrados.length === 0) {
             const placeholderNoData = ['Sem dados para este projeto'];
             desenharGraficoBarrasAgrupado('chartEngajamento', placeholderNoData, [0], [0]);
             desenharGraficoBarrasAgrupado('chartCustos', placeholderNoData, [0], [0]);
             desenharGraficoBarrasAgrupado('chartImpacto', placeholderNoData, [0], [0]);
             desenharGraficoBarrasAgrupado('chartAvaliacao', placeholderNoData, [0], [0]);
             desenharGraficoPizza('chartPieEngajamento', placeholderNoData, [0]);
             desenharGraficoPizza('chartPieCustos', placeholderNoData, [0]);
             desenharGraficoPizza('chartPieImpacto', placeholderNoData, [0]);
             desenharGraficoPizza('chartPieAvaliacao', placeholderNoData, [0]);
             return;
         }
        
        // Engajamento
        const dadosEngajamento = indicadoresFiltrados.filter(ind => ind.tipo === tiposDeIndicador.ENGAGEMENT);
        const labelsEngajamento = [...new Set(dadosEngajamento.map(d => d.periodo))].sort(); 
        const valoresEngajamento = labelsEngajamento.map(p => dadosEngajamento.find(d => d.periodo === p)?.valor || 0); 
        const metasEngajamento = labelsEngajamento.map(p => dadosEngajamento.find(d => d.periodo === p)?.meta || 0); 
        desenharGraficoBarrasAgrupado('chartEngajamento', labelsEngajamento, valoresEngajamento, metasEngajamento);
        desenharGraficoPizza('chartPieEngajamento', labelsEngajamento, valoresEngajamento);

        // Custos
        const dadosCustos = indicadoresFiltrados.filter(ind => ind.tipo === tiposDeIndicador.COST);
        const labelsCustos = [...new Set(dadosCustos.map(d => d.periodo))].sort();
        const valoresCustos = labelsCustos.map(p => dadosCustos.find(d => d.periodo === p)?.valor || 0);
        const metasCustos = labelsCustos.map(p => dadosCustos.find(d => d.periodo === p)?.meta || 0);
        desenharGraficoBarrasAgrupado('chartCustos', labelsCustos, valoresCustos, metasCustos);
        desenharGraficoPizza('chartPieCustos', labelsCustos, valoresCustos);
        
        // Impacto
        const dadosImpacto = indicadoresFiltrados.filter(ind => ind.tipo === tiposDeIndicador.IMPACT);
        const labelsImpacto = [...new Set(dadosImpacto.map(d => d.periodo))].sort();
        const valoresImpacto = labelsImpacto.map(p => dadosImpacto.find(d => d.periodo === p)?.valor || 0);
        const metasImpacto = labelsImpacto.map(p => dadosImpacto.find(d => d.periodo === p)?.meta || 0);
        desenharGraficoBarrasAgrupado('chartImpacto', labelsImpacto, valoresImpacto, metasImpacto);
        desenharGraficoPizza('chartPieImpacto', labelsImpacto, valoresImpacto);

        // Avaliação
        const dadosAvaliacao = indicadoresFiltrados.filter(ind => ind.tipo === tiposDeIndicador.FEEDBACK);
        const labelsAvaliacao = [...new Set(dadosAvaliacao.map(d => d.periodo))].sort();
        const valoresAvaliacao = labelsAvaliacao.map(p => dadosAvaliacao.find(d => d.periodo === p)?.valor || 0);
        const metasAvaliacao = labelsAvaliacao.map(p => dadosAvaliacao.find(d => d.periodo === p)?.meta || 0);
        desenharGraficoBarrasAgrupado('chartAvaliacao', labelsAvaliacao, valoresAvaliacao, metasAvaliacao);
        desenharGraficoPizza('chartPieAvaliacao', labelsAvaliacao, valoresAvaliacao);

    } catch (error) {
        console.error("Erro ao atualizar gráficos do dashboard:", error);
    }
}

/**
 * Atualiza o gráfico de comparação por período (filtrando por projeto também).
 */
async function atualizarChartPeriodo() {
    try {
        const selectedPeriodo = document.getElementById('filtro-dash-periodo').value;
        const selectedProject = document.getElementById('filtro-dash-projeto').value; // Pega o projeto
        const labels = ['Engajamento', 'Custos (R$)', 'Impacto Social', 'Avaliação'];
        
        if (!selectedPeriodo) {
            desenharGraficoBarrasAgrupado('chartPeriodoComparativo', labels, [0,0,0,0], [0,0,0,0]);
            return;
        }

        // Busca indicadores APENAS para esse período
        const response = await fetch(`${API_URL}/indicadores?periodo=${selectedPeriodo}`);
        let indicadoresDoPeriodo = await response.json();
        
        // Filtra também pelo projeto selecionado
        if (selectedProject) {
             indicadoresDoPeriodo = indicadoresDoPeriodo.filter(ind => ind.projeto === selectedProject);
        }
        
        // Agrega os valores 
        const agregados = {
            [tiposDeIndicador.ENGAGEMENT]: { valor: 0, meta: 0 },
            [tiposDeIndicador.COST]: { valor: 0, meta: 0 },
            [tiposDeIndicador.IMPACT]: { valor: 0, meta: 0 },
            [tiposDeIndicador.FEEDBACK]: { valor: 0, meta: 0, count: 0 } 
        };

        indicadoresDoPeriodo.forEach(ind => {
            if (agregados[ind.tipo]) {
                agregados[ind.tipo].valor += ind.valor;
                agregados[ind.tipo].meta += ind.meta;
                if(ind.tipo === tiposDeIndicador.FEEDBACK) {
                    agregados[ind.tipo].count++;
                }
            }
        });

        // Calcula média da avaliação
        if (agregados[tiposDeIndicador.FEEDBACK].count > 0) {
            agregados[tiposDeIndicador.FEEDBACK].valor /= agregados[tiposDeIndicador.FEEDBACK].count;
            agregados[tiposDeIndicador.FEEDBACK].meta /= agregados[tiposDeIndicador.FEEDBACK].count;
        }
        
        const valoresReais = [
            agregados[tiposDeIndicador.ENGAGEMENT].valor,
            agregados[tiposDeIndicador.COST].valor,
            agregados[tiposDeIndicador.IMPACT].valor,
            agregados[tiposDeIndicador.FEEDBACK].valor
        ];
        const valoresMeta = [
            agregados[tiposDeIndicador.ENGAGEMENT].meta,
            agregados[tiposDeIndicador.COST].meta,
            agregados[tiposDeIndicador.IMPACT].meta,
            agregados[tiposDeIndicador.FEEDBACK].meta
        ];
        
        desenharGraficoBarrasAgrupado('chartPeriodoComparativo', labels, valoresReais, valoresMeta);

    } catch (error) {
        console.error("Erro ao atualizar gráfico de período:", error);
    }
}
        
// =============================================
// FUNÇÕES DE EXPORTAÇÃO
// =============================================

function getFiltrosAtuais(tipo) {
    let params = {};
    if (tipo === 'colaboradores') {
        params = {
            cargo: document.getElementById('filtro-colab-cargo').value,
            projeto: document.getElementById('filtro-colab-projeto').value,
            setor: document.getElementById('filtro-colab-setor').value,
            ano: document.getElementById('filtro-colab-ano').value
        };
    } else if (tipo === 'parceiros') {
        params = {
            tipo: document.getElementById('filtro-parc-tipo').value,
            status: document.getElementById('filtro-parc-status').value
        };
    } else if (tipo === 'projetos') {
         params = {
            periodo: document.getElementById('filtro-proj-periodo').value,
            projeto: document.getElementById('filtro-proj-projeto').value
        };
    } else if (tipo === 'indicadores') {
        params = {
            projeto: document.getElementById('filtro-ind-projeto').value,
            periodo: document.getElementById('filtro-ind-periodo').value
        };
    }
    return construirQueryString(params);
}

function exportarColaboradoresCSV() {
    const queryString = getFiltrosAtuais('colaboradores');
    window.location.href = `${API_URL}/export/colaboradores.csv${queryString}`;
}
function exportarParceirosCSV() {
    const queryString = getFiltrosAtuais('parceiros');
    window.location.href = `${API_URL}/export/parceiros.csv${queryString}`;
}
function exportarProjetosCSV() {
    const queryString = getFiltrosAtuais('projetos');
    window.location.href = `${API_URL}/export/projetos.csv${queryString}`;
}
function exportarIndicadoresCSV() {
    const queryString = getFiltrosAtuais('indicadores');
    window.location.href = `${API_URL}/export/indicadores.csv${queryString}`;
}

async function exportarDashboardPDF() {
    const loadingElement = document.getElementById('pdf-export-loading');
    loadingElement.style.display = 'inline'; 
    
    const dashboardElement = document.getElementById('dashboard');
    const mainContent = document.querySelector('.main-content');
    const originalScrollTop = mainContent.scrollTop;
    mainContent.scrollTop = 0; // Rola para o topo para captura completa
    
    const canvas = await html2canvas(dashboardElement, {
        scale: 2, 
        useCORS: true 
    });
    
    mainContent.scrollTop = originalScrollTop; // Retorna a rolagem
    
    const imgData = canvas.toDataURL('image/png');
    
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({
        orientation: 'p', 
        unit: 'mm', 
        format: 'a4' 
    });

    const pdfWidth = pdf.internal.pageSize.getWidth();
    const pdfHeight = pdf.internal.pageSize.getHeight();
    const imgProps = pdf.getImageProperties(imgData);
    const imgWidth = imgProps.width;
    const imgHeight = imgProps.height;
    
    const ratio = Math.min((pdfWidth * 0.9) / imgWidth, (pdfHeight * 0.95) / imgHeight); // Usa 90-95% da página
    const finalWidth = imgWidth * ratio;
    const finalHeight = imgHeight * ratio;
    
    const x = (pdfWidth - finalWidth) / 2;
    const y = (pdfHeight - finalHeight) / 2;

    pdf.addImage(imgData, 'PNG', x, y, finalWidth, finalHeight);
    pdf.save('dashboard-esf.pdf');
    
    loadingElement.style.display = 'none'; 
}

// =============================================
// FUNÇÕES GENÉRICAS DE EDIÇÃO IN-LINE
// =============================================

function cancelarEdicaoLinhaGenerico(buttonElementOrRow) {
    const linha = buttonElementOrRow.closest ? buttonElementOrRow.closest('tr') : buttonElementOrRow; 
    if (linha && linha.dataset.originalHtml) {
         linha.innerHTML = linha.dataset.originalHtml; 
         delete linha.dataset.originalHtml; 
         linha.classList.remove('editing-row');
    }
}

function finalizarEdicaoLinhaGenerico(linha, dataToShow, tipo) {
     linha.dataset.item = JSON.stringify(dataToShow).replace(/"/g, "'"); 
     
     let novoHTML = '';
     if (tipo === 'colaboradores') {
         novoHTML = `
            <td data-field="nome">${dataToShow.nome}</td>
            <td data-field="cargo">${dataToShow.cargo}</td>
            <td data-field="projeto">${dataToShow.projeto}</td>
            <td data-field="setor">${dataToShow.setor}</td>
            <td data-field="admissao">${dataToShow.admissao}</td>
            <td class="col-acoes admin-only">
                <button class="warning" onclick='iniciarEdicaoLinhaColaborador(this)'>Editar</button>
                <button class="danger" onclick="excluirItem('colaboradores', ${dataToShow.id})">Excluir</button>
            </td>`;
     } else if (tipo === 'parceiros') {
         novoHTML = `
            <td data-field="instituicao">${dataToShow.instituicao}</td>
            <td data-field="tipo">${dataToShow.tipo}</td>
            <td data-field="contato">${dataToShow.contato || ''}</td>
            <td data-field="objetivo">${dataToShow.objetivo || ''}</td>
            <td data-field="status">${dataToShow.status}</td>
            <td class="col-acoes admin-only">
                <button class="warning" onclick='iniciarEdicaoLinhaParceiro(this)'>Editar</button>
                <button class="danger" onclick="excluirItem('parceiros', ${dataToShow.id})">Excluir</button>
            </td>`;
     } else if (tipo === 'projetos') {
          novoHTML = `
            <td data-field="nome">${dataToShow.nome}</td>
            <td data-field="periodo">${dataToShow.periodo}</td>
            <td data-field="responsaveis">${dataToShow.responsaveis}</td>
            <td data-field="resultados">${dataToShow.resultados || ''}</td>
            <td class="col-acoes admin-only">
                 <button class="warning" onclick='iniciarEdicaoLinhaProjeto(this)'>Editar</button>
                <button class="danger" onclick="excluirItem('projetos', ${dataToShow.id})">Excluir</button>
            </td>`;
     } else if (tipo === 'indicadores') {
          let valorFormatado = dataToShow.valor;
          let metaFormatada = dataToShow.meta;
          // Formata valores numéricos para exibição
          if(typeof dataToShow.valor === 'number' && dataToShow.tipo === tiposDeIndicador.COST) {
              valorFormatado = dataToShow.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
              metaFormatada = (dataToShow.meta || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
          } else if (typeof dataToShow.valor === 'number') {
               valorFormatado = dataToShow.valor.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
               metaFormatada = (dataToShow.meta || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
          }
          novoHTML = `
            <td data-field="tipo">${dataToShow.tipo}</td>
            <td data-field="valor">${valorFormatado}</td>
            <td data-field="meta">${metaFormatada}</td>
            <td data-field="periodo">${dataToShow.periodo}</td>
            <td class="col-acoes admin-only">
                <button class="warning" onclick='iniciarEdicaoLinhaIndicador(this)'>Editar</button>
                <button class="danger" onclick="excluirItem('indicadores', ${dataToShow.id})">Excluir</button>
            </td>`;
     }
     
     linha.innerHTML = novoHTML;
     delete linha.dataset.originalHtml;
     linha.classList.remove('editing-row');
}


// =============================================
// FUNÇÕES DE EXCLUSÃO
// =============================================
async function excluirItem(tipo, id) {
     if (!confirm(`Tem certeza que deseja excluir este item da seção "${tipo}"?`)) {
        return;
    }
    
    try {
        const response = await fetch(`${API_URL}/${tipo}/${id}`, {
            method: 'DELETE'
        });

        if (response.ok) {
            // Recarrega os dados da seção específica e o dashboard
            switch (tipo) {
                case 'colaboradores': carregarColaboradores(); break;
                case 'parceiros': carregarParceiros(); break;
                case 'projetos': 
                    await carregarProjetos(); 
                    carregarIndicadores(); 
                    break; 
                case 'indicadores': carregarIndicadores(); break;
            }
            carregarDashboardCards(); 
            atualizarDashboardCharts(); 
            atualizarChartPeriodo();
        } else {
            alert(`Falha ao excluir item.`);
        }
    } catch (error) {
        console.error(`Erro ao excluir ${tipo}:`, error);
        alert(`Erro de conexão ao excluir item.`);
    }
}

// =============================================
// SEÇÃO COLABORADORES (EDIÇÃO IN-LINE)
// =============================================

function iniciarEdicaoLinhaColaborador(buttonElement) {
    const linha = buttonElement.closest('tr'); 
    const itemData = JSON.parse(linha.dataset.item.replace(/'/g, '"')); 
    
    const linhaEmEdicao = document.querySelector('tr.editing-row');
    if (linhaEmEdicao) cancelarEdicaoLinhaGenerico(linhaEmEdicao);
    
    linha.dataset.originalHtml = linha.innerHTML; 
    linha.classList.add('editing-row');

    linha.querySelectorAll('td[data-field]').forEach(td => {
        const fieldName = td.dataset.field;
        const currentValue = itemData[fieldName];
        td.classList.add('editing'); 
        td.innerHTML = ''; 

        if (fieldName === 'cargo') {
            const select = document.createElement('select');
            select.innerHTML = `
                <option value="Assessor">Assessor</option>
                <option value="Diretor">Diretor</option>
                <option value="Vice Presidente">Vice Presidente</option>
                <option value="Presidente">Presidente</option>
            `;
            select.value = currentValue;
            td.appendChild(select);
        } else if (fieldName === 'projeto') {
            const select = document.createElement('select');
            todosProjetosCache.forEach(proj => { 
                 const option = document.createElement('option');
                 option.value = proj.nome; option.textContent = proj.nome;
                 select.appendChild(option);
            });
            select.value = currentValue;
            td.appendChild(select);
        } else if (fieldName === 'setor') {
             const select = document.createElement('select');
             select.innerHTML = `
                <option value="Comunicação">Comunicação</option>
                <option value="Geral">Geral</option>
                <option value="Qualidade">Qualidade</option>
                <option value="Recursos Humanos">Recursos Humanos</option>
             `;
             select.value = currentValue;
             td.appendChild(select);
        } else if (fieldName === 'admissao') {
             const input = document.createElement('input');
             input.type = 'date'; input.value = currentValue;
             td.appendChild(input);
        } else { // 'nome'
            const input = document.createElement('input');
            input.type = 'text'; input.value = currentValue;
            td.appendChild(input);
        }
    });

    const tdAcoes = linha.querySelector('td.col-acoes');
    tdAcoes.innerHTML = `
        <button class="warning" onclick="salvarEdicaoLinhaColaborador(this)">Salvar</button>
        <button class="secondary" onclick="cancelarEdicaoLinhaGenerico(this)">Cancelar</button>
    `;
}

async function salvarEdicaoLinhaColaborador(buttonElement) {
     const linha = buttonElement.closest('tr');
     const itemId = JSON.parse(linha.dataset.item.replace(/'/g, '"')).id;
     const updatedData = {};

     linha.querySelectorAll('td[data-field]').forEach(td => {
         const fieldName = td.dataset.field;
         const inputElement = td.querySelector('input, select');
         if (inputElement) updatedData[fieldName] = inputElement.value;
     });

     const sucesso = await salvarOuAtualizarFormulario('/colaboradores', updatedData, itemId);

     if (sucesso) {
         finalizarEdicaoLinhaGenerico(linha, sucesso.colaborador, 'colaboradores');
         carregarDashboardCards(); 
     } else {
         alert("Erro ao salvar alterações.");
     }
}

async function carregarColaboradores(params = {}) {
    try {
        const queryString = construirQueryString(params);
        const response = await fetch(`${API_URL}/colaboradores${queryString}`);
        const colaboradores = await response.json();
        const tbody = document.getElementById('tabela-colaboradores-corpo');
        tbody.innerHTML = ''; 
        
        colaboradores.forEach(colab => {
            const tr = document.createElement('tr');
            tr.dataset.item = JSON.stringify(colab).replace(/"/g, "'"); 
            tr.innerHTML = `
                <td data-field="nome">${colab.nome}</td>
                <td data-field="cargo">${colab.cargo}</td>
                <td data-field="projeto">${colab.projeto}</td>
                <td data-field="setor">${colab.setor}</td>
                <td data-field="admissao">${colab.admissao}</td>
                <td class="col-acoes admin-only">
                    <button class="warning" onclick='iniciarEdicaoLinhaColaborador(this)'>Editar</button>
                    <button class="danger" onclick="excluirItem('colaboradores', ${colab.id})">Excluir</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (error) {
        console.error('Erro ao carregar colaboradores:', error);
    }
}

function filtrarColaboradores() {
    const params = {
        cargo: document.getElementById('filtro-colab-cargo').value,
        projeto: document.getElementById('filtro-colab-projeto').value,
        setor: document.getElementById('filtro-colab-setor').value,
        ano: document.getElementById('filtro-colab-ano').value
    };
    carregarColaboradores(params);
}
function limparFiltrosColaboradores() {
    document.getElementById('filtro-colab-cargo').value = '';
    document.getElementById('filtro-colab-projeto').value = '';
    document.getElementById('filtro-colab-setor').value = '';
    document.getElementById('filtro-colab-ano').value = '';
    carregarColaboradores();
}

// =============================================
// SEÇÃO PARCEIROS (EDIÇÃO IN-LINE)
// =============================================

function iniciarEdicaoLinhaParceiro(buttonElement) {
    const linha = buttonElement.closest('tr'); 
    const itemData = JSON.parse(linha.dataset.item.replace(/'/g, '"')); 
    
    const linhaEmEdicao = document.querySelector('tr.editing-row');
    if (linhaEmEdicao) cancelarEdicaoLinhaGenerico(linhaEmEdicao);
    
    linha.dataset.originalHtml = linha.innerHTML; 
    linha.classList.add('editing-row');

    linha.querySelectorAll('td[data-field]').forEach(td => {
        const fieldName = td.dataset.field;
        const currentValue = itemData[fieldName];
        td.classList.add('editing'); 
        td.innerHTML = ''; 

        if (fieldName === 'tipo') {
            const select = document.createElement('select');
            select.innerHTML = `
                <option value="Empresa">Empresa</option>
                <option value="Universidade">Universidade</option>
                <option value="Comunidade">Comunidade</option>
                <option value="ONG Parceira">ONG Parceira</option>
                <option value="Outro">Outro</option>
            `;
            select.value = currentValue;
            td.appendChild(select);
        } else if (fieldName === 'status') {
             const select = document.createElement('select');
             select.innerHTML = `
                <option value="Ativo">Ativo</option>
                <option value="Em Negociação">Em Negociação</option>
                <option value="Finalizado">Finalizado</option>
             `;
             select.value = currentValue;
             td.appendChild(select);
        } else { // instituicao, contato, objetivo
            const input = document.createElement('input');
            input.type = 'text'; input.value = currentValue || ''; 
            td.appendChild(input);
        }
    });

    const tdAcoes = linha.querySelector('td.col-acoes');
    tdAcoes.innerHTML = `
        <button class="warning" onclick="salvarEdicaoLinhaParceiro(this)">Salvar</button>
        <button class="secondary" onclick="cancelarEdicaoLinhaGenerico(this)">Cancelar</button>
    `;
}

async function salvarEdicaoLinhaParceiro(buttonElement) {
     const linha = buttonElement.closest('tr');
     const itemId = JSON.parse(linha.dataset.item.replace(/'/g, '"')).id;
     const updatedData = {};

     linha.querySelectorAll('td[data-field]').forEach(td => {
         const fieldName = td.dataset.field;
         const inputElement = td.querySelector('input, select');
         if (inputElement) updatedData[fieldName] = inputElement.value;
     });

     const sucesso = await salvarOuAtualizarFormulario('/parceiros', updatedData, itemId);

     if (sucesso) {
         finalizarEdicaoLinhaGenerico(linha, sucesso.parceiro, 'parceiros');
         carregarDashboardCards(); 
     } else {
         alert("Erro ao salvar alterações.");
     }
}

async function carregarParceiros(params = {}) {
    try {
        const queryString = construirQueryString(params);
        const response = await fetch(`${API_URL}/parceiros${queryString}`);
        const parceiros = await response.json();
        const tbody = document.getElementById('tabela-parceiros-corpo');
        tbody.innerHTML = ''; 
        
        parceiros.forEach(parc => {
            const tr = document.createElement('tr');
            tr.dataset.item = JSON.stringify(parc).replace(/"/g, "'");
            tr.innerHTML = `
                <td data-field="instituicao">${parc.instituicao}</td>
                <td data-field="tipo">${parc.tipo}</td>
                <td data-field="contato">${parc.contato || ''}</td>
                <td data-field="objetivo">${parc.objetivo || ''}</td>
                <td data-field="status">${parc.status}</td>
                <td class="col-acoes admin-only">
                    <button class="warning" onclick='iniciarEdicaoLinhaParceiro(this)'>Editar</button>
                    <button class="danger" onclick="excluirItem('parceiros', ${parc.id})">Excluir</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
    } catch (error) {
        console.error('Erro ao carregar parceiros:', error);
    }
}

function filtrarParceiros() {
    const params = {
        tipo: document.getElementById('filtro-parc-tipo').value,
        status: document.getElementById('filtro-parc-status').value
    };
    carregarParceiros(params);
}
function limparFiltrosParceiros() {
    document.getElementById('filtro-parc-tipo').value = '';
    document.getElementById('filtro-parc-status').value = '';
    carregarParceiros();
}


// =============================================
// SEÇÃO PROJETOS (EDIÇÃO IN-LINE)
// =============================================

 function iniciarEdicaoLinhaProjeto(buttonElement) {
    const linha = buttonElement.closest('tr'); 
    const itemData = JSON.parse(linha.dataset.item.replace(/'/g, '"')); 
    
    const linhaEmEdicao = document.querySelector('tr.editing-row');
    if (linhaEmEdicao) cancelarEdicaoLinhaGenerico(linhaEmEdicao);
    
    linha.dataset.originalHtml = linha.innerHTML; 
    linha.classList.add('editing-row');

    linha.querySelectorAll('td[data-field]').forEach(td => {
        const fieldName = td.dataset.field;
        const currentValue = itemData[fieldName];
        td.classList.add('editing'); 
        td.innerHTML = ''; 

        if (fieldName === 'resultados') {
             const textarea = document.createElement('textarea');
             textarea.value = currentValue || '';
             td.appendChild(textarea);
        } else { // nome, periodo, responsaveis
            const input = document.createElement('input');
            input.type = 'text'; 
            input.value = currentValue || ''; 
            td.appendChild(input);
        }
    });

    const tdAcoes = linha.querySelector('td.col-acoes');
    tdAcoes.innerHTML = `
        <button class="warning" onclick="salvarEdicaoLinhaProjeto(this)">Salvar</button>
        <button class="secondary" onclick="cancelarEdicaoLinhaGenerico(this)">Cancelar</button>
    `;
}

async function salvarEdicaoLinhaProjeto(buttonElement) {
     const linha = buttonElement.closest('tr');
     const itemId = JSON.parse(linha.dataset.item.replace(/'/g, '"')).id;
     const updatedData = {};

     linha.querySelectorAll('td[data-field]').forEach(td => {
         const fieldName = td.dataset.field;
         const inputElement = td.querySelector('input, textarea'); 
         if (inputElement) updatedData[fieldName] = inputElement.value;
     });

     const sucesso = await salvarOuAtualizarFormulario('/projetos', updatedData, itemId);

     if (sucesso) {
         // Não chama finalizarEdicaoLinhaGenerico aqui
         // Precisa recarregar tudo pois os nomes de projeto (e selects) podem ter mudado
         await carregarProjetos(); 
         await carregarIndicadores(); 
         carregarDashboardCards(); 
         atualizarDashboardCharts();
     } else {
         alert("Erro ao salvar alterações.");
     }
}

async function carregarProjetos(params = {}) {
    try {
        // Busca TODOS os projetos primeiro para popular os filtros e cache
        const allProjResponse = await fetch(`${API_URL}/projetos`);
        todosProjetosCache = await allProjResponse.json(); 
        
        const todosPeriodos = todosProjetosCache.map(p => p.periodo);
        const todosNomes = todosProjetosCache.map(p => p.nome);
        
        popularSelect('filtro-proj-periodo', todosPeriodos);
        popularSelect('filtro-proj-projeto', todosNomes);
        popularSelect('colab-projeto-select', todosNomes); 
        popularSelect('filtro-colab-projeto', todosNomes); 
        popularSelect('ind-projeto-select', todosNomes);   
        popularSelect('filtro-ind-projeto', todosNomes);   
        popularSelect('filtro-dash-projeto', todosNomes, true); 

        // Agora busca os projetos filtrados para exibir na tabela
        const queryString = construirQueryString(params);
        const response = await fetch(`${API_URL}/projetos${queryString}`);
        const projetosFiltrados = await response.json();
        
        const tbody = document.getElementById('tabela-projetos-corpo');
        tbody.innerHTML = '';
        
        projetosFiltrados.forEach(proj => {
            const tr = document.createElement('tr');
            tr.dataset.item = JSON.stringify(proj).replace(/"/g, "'");
            tr.innerHTML = `
                <td data-field="nome">${proj.nome}</td>
                <td data-field="periodo">${proj.periodo}</td>
                <td data-field="responsaveis">${proj.responsaveis}</td>
                <td data-field="resultados">${proj.resultados || ''}</td>
                <td class="col-acoes admin-only">
                     <button class="warning" onclick='iniciarEdicaoLinhaProjeto(this)'>Editar</button>
                    <button class="danger" onclick="excluirItem('projetos', ${proj.id})">Excluir</button>
                </td>
            `;
            tbody.appendChild(tr);
        });
        
    } catch (error) {
        console.error('Erro ao carregar projetos:', error);
    }
}

function filtrarProjetos() {
    const params = {
        periodo: document.getElementById('filtro-proj-periodo').value,
        projeto: document.getElementById('filtro-proj-projeto').value
    };
    carregarProjetos(params);
}
function limparFiltrosProjetos() {
    document.getElementById('filtro-proj-periodo').value = '';
    document.getElementById('filtro-proj-projeto').value = '';
    carregarProjetos();
}

// =============================================
// SEÇÃO INDICADORES (EDIÇÃO IN-LINE)
// =============================================

function iniciarEdicaoLinhaIndicador(buttonElement) {
    const linha = buttonElement.closest('tr'); 
    const itemData = JSON.parse(linha.dataset.item.replace(/'/g, '"')); 
    
    const linhaEmEdicao = document.querySelector('tr.editing-row');
    if (linhaEmEdicao) cancelarEdicaoLinhaGenerico(linhaEmEdicao);
    
    linha.dataset.originalHtml = linha.innerHTML; 
    linha.classList.add('editing-row');

    linha.querySelectorAll('td[data-field]').forEach(td => {
        const fieldName = td.dataset.field;
        const currentValue = itemData[fieldName];
        td.classList.add('editing'); 
        td.innerHTML = ''; 

        if (fieldName === 'tipo') {
            const select = document.createElement('select');
            select.innerHTML = `
                <option value="Engajamento (Nº de inscritos, participantes)">Engajamento (Nº de inscritos, participantes)</option>
                <option value="Custos (R$)">Custos (R$)</option>
                <option value="Impacto Social (Nº de beneficiários diretos)">Impacto Social (Nº de beneficiários diretos)</option>
                <option value="Avaliação (Nota média de feedback)">Avaliação (Nota média de feedback)</option>
            `;
            select.value = currentValue;
            td.appendChild(select);
        } else if (fieldName === 'valor' || fieldName === 'meta') {
             const input = document.createElement('input');
             input.type = 'number'; 
             input.step = 'any'; // Permite decimais
             input.value = currentValue;
             td.appendChild(input);
        } else { // periodo
            const input = document.createElement('input');
            input.type = 'text'; 
            input.value = currentValue || ''; 
            td.appendChild(input);
        }
    });

    const tdAcoes = linha.querySelector('td.col-acoes');
    tdAcoes.innerHTML = `
        <button class="warning" onclick="salvarEdicaoLinhaIndicador(this)">Salvar</button>
        <button class="secondary" onclick="cancelarEdicaoLinhaGenerico(this)">Cancelar</button>
    `;
}

async function salvarEdicaoLinhaIndicador(buttonElement) {
     const linha = buttonElement.closest('tr');
     const originalItemData = JSON.parse(linha.dataset.item.replace(/'/g, '"'));
     const itemId = originalItemData.id;
     // Mantém o projeto original, pois ele não é editável na linha
     const updatedData = { projeto: originalItemData.projeto }; 

     linha.querySelectorAll('td[data-field]').forEach(td => {
         const fieldName = td.dataset.field;
         const inputElement = td.querySelector('input, select');
         if (inputElement) updatedData[fieldName] = inputElement.value;
     });

     const sucesso = await salvarOuAtualizarFormulario('/indicadores', updatedData, itemId);

     if (sucesso) {
         finalizarEdicaoLinhaGenerico(linha, sucesso.indicador, 'indicadores');
         carregarDashboardCards(); 
         atualizarDashboardCharts();
         atualizarChartPeriodo();
     } else {
         alert("Erro ao salvar alterações.");
     }
}

async function carregarIndicadores(params = {}) {
    try {
         // Busca TODOS os indicadores primeiro para popular os filtros
        const allIndResponse = await fetch(`${API_URL}/indicadores`);
        const todosIndicadores = await allIndResponse.json();
        
        // Popula o select de período
        const todosPeriodos = [...new Set(todosIndicadores.map(i => i.periodo))];
        popularSelect('filtro-ind-periodo', todosPeriodos);
        popularSelect('filtro-dash-periodo', todosPeriodos); // Popula filtro do Dashboard

        // Agora busca os indicadores filtrados
        const queryString = construirQueryString(params);
        const response = await fetch(`${API_URL}/indicadores${queryString}`);
        const indicadoresFiltrados = await response.json();
        
        const container = document.getElementById('indicadores-por-projeto-container');
        container.innerHTML = ''; // Limpa o container

        // 1. Agrupa os indicadores por projeto
        const projetosGrupo = {};
        indicadoresFiltrados.forEach(ind => {
            const nomeProjeto = ind.projeto;
            if (!projetosGrupo[nomeProjeto]) {
                projetosGrupo[nomeProjeto] = []; // Cria um array para este projeto
            }
            projetosGrupo[nomeProjeto].push(ind); // Adiciona o indicador ao array
        });

        // 2. Verifica se algum indicador foi encontrado
        if (Object.keys(projetosGrupo).length === 0) {
            container.innerHTML = '<div class="vazio-mensagem">Nenhum indicador encontrado para estes filtros.</div>';
            return;
        }

        // 3. Cria um <h2> e uma <table> para cada projeto
        Object.keys(projetosGrupo).sort().forEach((nomeProjeto, index) => {
            const tabelaId = `tabela-indicador-proj-${index}`; 
            
            const h2 = document.createElement('h2');
            h2.className = 'h2-clicavel';
            const icon = document.createElement('span');
            icon.className = 'toggle-icon';
            icon.textContent = '+';
            const text = document.createElement('span');
            text.textContent = nomeProjeto;
            h2.appendChild(text); 
            h2.appendChild(icon); 
            h2.onclick = () => toggleTabelaIndicador(tabelaId, icon);
            container.appendChild(h2);

            const table = document.createElement('table');
            table.id = tabelaId;
            table.className = 'data-table';
            table.innerHTML = `
                <thead>
                    <tr>
                        <th>Tipo de Indicador</th>
                        <th>Valor Real</th>
                        <th>Meta</th>
                        <th>Período</th>
                        <th class="col-acoes admin-only">Ações</th>
                    </tr>
                </thead>
            `;
            
            const tbody = document.createElement('tbody');
            const indicadoresDoProjeto = projetosGrupo[nomeProjeto];
            
            indicadoresDoProjeto.forEach(ind => {
                const tr = document.createElement('tr');
                tr.dataset.item = JSON.stringify(ind).replace(/"/g, "'"); // Guarda dados para edição
                
                let valorFormatado = ind.valor;
                let metaFormatada = ind.meta;
                if(typeof ind.valor === 'number' && ind.tipo === tiposDeIndicador.COST) {
                    valorFormatado = ind.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                    metaFormatada = (ind.meta || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                } else if (typeof ind.valor === 'number') {
                     valorFormatado = ind.valor.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
                     metaFormatada = (ind.meta || 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
                }
                
                tr.innerHTML = `
                    <td data-field="tipo">${ind.tipo}</td>
                    <td data-field="valor">${valorFormatado}</td>
                    <td data-field="meta">${metaFormatada}</td>
                    <td data-field="periodo">${ind.periodo}</td>
                    <td class="col-acoes admin-only">
                        <button class="warning" onclick='iniciarEdicaoLinhaIndicador(this)'>Editar</button>
                        <button class="danger" onclick="excluirItem('indicadores', ${ind.id})">Excluir</button>
                    </td>
                `;
                tbody.appendChild(tr);
            });

            table.appendChild(tbody);
            container.appendChild(table);
        });

    } catch (error) {
        console.error('Erro ao carregar indicadores:', error);
    }
}

function filtrarIndicadores() {
    const params = {
        projeto: document.getElementById('filtro-ind-projeto').value,
        periodo: document.getElementById('filtro-ind-periodo').value
    };
    carregarIndicadores(params);
}
function limparFiltrosIndicadores() {
    document.getElementById('filtro-ind-projeto').value = '';
    document.getElementById('filtro-ind-periodo').value = '';
    carregarIndicadores();
}

// =============================================
// FUNÇÕES DE SALVAR/ATUALIZAR (GENÉRICA)
// =============================================
async function salvarOuAtualizarFormulario(endpoint, dados, id = null) {
     const method = id ? 'PUT' : 'POST'; 
    const url = id ? `${API_URL}${endpoint}/${id}` : `${API_URL}${endpoint}`; 
    
    try {
        const response = await fetch(url, {
            method: method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(dados),
        });
        
        if (!response.ok) {
            const erro = await response.json();
            throw new Error(erro.erro || `Falha ao ${id ? 'atualizar' : 'salvar'} no servidor.`);
        }
        return await response.json();
        
    } catch (error) {
        console.error(`Erro ao ${id ? 'atualizar' : 'salvar'} em ${endpoint}:`, error);
        alert(`Erro ao ${id ? 'atualizar' : 'salvar'} dados: ${error.message}`);
        return null;
    }
}

// --- INICIALIZAÇÃO E EVENT LISTENERS ---

// 1. Ao carregar a página, verifica se está logado
document.addEventListener('DOMContentLoaded', async () => {
    // Registra o plugin de labels do Chart.js
    Chart.register(ChartDataLabels);
    
    // Adiciona listener ao formulário de login
    document.getElementById('login-form').addEventListener('submit', handleLogin);

    // Verifica se há um usuário salvo na sessão
    const savedRole = sessionStorage.getItem('userRole');
    if (savedRole) {
        iniciarSessao(savedRole); // Se sim, inicia o app
    } else {
         document.getElementById('login-page').style.display = 'flex'; // Se não, mostra login
    }
});

// 2. Configura o "submit" do formulário de Colaboradores (usado APENAS PARA NOVO)
document.getElementById('form-colaborador').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('colab-edit-id').value; 
    if(id) return; 
    
    const dados = {
        nome: document.getElementById('colab-nome').value,
        cargo: document.getElementById('colab-cargo').value,
        projeto: document.getElementById('colab-projeto-select').value,
        setor: document.getElementById('colab-setor').value,
        admissao: document.getElementById('colab-admissao').value,
    };
    const sucesso = await salvarOuAtualizarFormulario('/colaboradores', dados, null); // Sempre POST
    if (sucesso) {
        cancelarEdicao('form-colaborador'); 
        carregarColaboradores(); 
        carregarDashboardCards(); 
    }
});

// 3. Configura o "submit" do formulário de Parceiros (usado APENAS PARA NOVO)
document.getElementById('form-parceiro').addEventListener('submit', async (e) => {
    e.preventDefault();
     const id = document.getElementById('parc-edit-id').value;
     if(id) return; 

    const dados = {
        instituicao: document.getElementById('parc-nome').value,
        tipo: document.getElementById('parc-tipo').value,
        contato: document.getElementById('parc-contato-nome').value,
        objetivo: document.getElementById('parc-objetivo').value,
        status: document.getElementById('parc-status').value,
    };
    const sucesso = await salvarOuAtualizarFormulario('/parceiros', dados, null);
    if (sucesso) {
        cancelarEdicao('form-parceiro');
        carregarParceiros();
        carregarDashboardCards();
    }
});

// 4. Configura o "submit" do formulário de Projetos (usado APENAS PARA NOVO)
document.getElementById('form-projeto').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('proj-edit-id').value;
     if(id) return; 
     
    const dados = {
        nome: document.getElementById('proj-nome').value,
        periodo: document.getElementById('proj-periodo').value,
        responsaveis: document.getElementById('proj-responsaveis').value,
        resultados: document.getElementById('proj-resultados').value,
    };
    const sucesso = await salvarOuAtualizarFormulario('/projetos', dados, null);
    if (sucesso) {
        cancelarEdicao('form-projeto');
        await carregarProjetos(); 
        await carregarIndicadores();
        carregarDashboardCards();
        atualizarDashboardCharts();
    }
});

// 5. Configura o "submit" do formulário de Indicadores (usado APENAS PARA NOVO)
document.getElementById('form-indicador').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('ind-edit-id').value;
     if(id) return; 
     
    const dados = {
        projeto: document.getElementById('ind-projeto-select').value,
        periodo: document.getElementById('ind-periodo').value,
        tipo: document.getElementById('ind-tipo').value,
        valor: document.getElementById('ind-valor').value, 
        meta: document.getElementById('ind-meta').value, // Adicionado campo meta
    };
    const sucesso = await salvarOuAtualizarFormulario('/indicadores', dados, null);
    if (sucesso) {
        cancelarEdicao('form-indicador');
        carregarIndicadores(); 
        carregarDashboardCards();
        atualizarDashboardCharts();
        atualizarChartPeriodo();
    }
});