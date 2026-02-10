let currentView = 'dashboard';
let currentImovelId = null;
let currentFilters = {};
let charts = {};
let confirmCallback = null;

// DOM Ready
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Safety timeout to hide skeleton after 5 seconds max
        const safetyTimeout = setTimeout(() => {
            hideSkeleton();
            showToast('Sistema carregado (modo de compatibilidade)', 'warning');
        }, 5000);
        
        // Initialize Database
        await initDB().catch(err => {
            console.warn('IndexedDB failed, will use localStorage:', err);
        });
        
        clearTimeout(safetyTimeout);
        
        // Initialize app
        await init();
        
        // Hide skeleton
        hideSkeleton();
        
    } catch (error) {
        console.error('Initialization error:', error);
        hideSkeleton();
        showToast('Erro ao inicializar. Recarregue a página.', 'error');
    }
});

function hideSkeleton() {
    const skeleton = document.getElementById('skeletonScreen');
    if (skeleton) {
        skeleton.style.opacity = '0';
        skeleton.style.transition = 'opacity 0.5s ease';
        setTimeout(() => {
            skeleton.style.display = 'none';
        }, 500);
    }
}

// Initialize Application
async function init() {
    // Initialize Lucide icons
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
    
    // Setup event listeners
    setupEventListeners();
    
    // Load initial data
    await loadDashboard();
    await loadImoveis();
    setupExportSelect();
    populateAnoSelect();
    
    // Setup forms
    setupForms();
    
    console.log('App initialized successfully');
}

// Event Listeners
function setupEventListeners() {
    // Close modals on ESC
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
            closeAllModals();
        }
    });
    
    // Close modals on outside click
    document.querySelectorAll('[id^="modal-"]').forEach(modal => {
        modal.addEventListener('click', (e) => {
            if (e.target === modal) {
                const modalName = modal.id.replace('modal-', '');
                closeModal(modalName);
            }
        });
    });
}

function setupForms() {
    // Imovel Form
    const imovelForm = document.getElementById('imovelForm');
    if (imovelForm) {
        imovelForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await saveImovel();
        });
    }
    
    // Despesa Form
    const despesaForm = document.getElementById('despesaForm');
    if (despesaForm) {
        despesaForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await saveDespesa();
        });
    }
    
    // Recebimento Form
    const recebimentoForm = document.getElementById('recebimentoForm');
    if (recebimentoForm) {
        recebimentoForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            await saveRecebimento();
        });
    }
}

// Navigation
function showView(viewName, params = {}) {
    // Hide all views
    document.querySelectorAll('.view-section').forEach(section => {
        section.classList.add('hidden');
    });
    
    // Update nav buttons
    document.querySelectorAll('.nav-btn').forEach(btn => {
        btn.classList.remove('bg-primary-600', 'text-white');
        btn.classList.add('text-gray-300');
    });
    
    // Show target view
    const targetView = document.getElementById(`view-${viewName}`);
    if (targetView) {
        targetView.classList.remove('hidden');
        targetView.classList.add('animate-fade-in');
    }
    
    // Highlight nav button
    const navBtn = document.querySelector(`button[onclick="showView('${viewName}')"]`);
    if (navBtn) {
        navBtn.classList.add('bg-primary-600', 'text-white');
        navBtn.classList.remove('text-gray-300');
    }
    
    currentView = viewName;
    
    // Special handling for specific views
    if (viewName === 'imovel-detail') {
        currentImovelId = params.id;
        loadImovelDetail(params.id);
    } else if (viewName === 'imoveis') {
        loadImoveis();
    } else if (viewName === 'dashboard') {
        loadDashboard();
    } else if (viewName === 'import-export') {
        setupExportSelect();
    }
    
    // Close mobile menu if open
    if (window.innerWidth < 1024) {
        const sidebar = document.getElementById('sidebar');
        const overlay = document.getElementById('overlay');
        if (sidebar) sidebar.classList.add('-translate-x-full');
        if (overlay) overlay.classList.add('hidden');
    }
    
    // Re-initialize icons
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function toggleMobileMenu() {
    const sidebar = document.getElementById('sidebar');
    const overlay = document.getElementById('overlay');
    if (sidebar && overlay) {
        sidebar.classList.toggle('-translate-x-full');
        overlay.classList.toggle('hidden');
    }
}

// Dashboard
async function loadDashboard() {
    try {
        const imoveis = await getAll('imoveis');
        const despesas = await getAll('despesas');
        const recebimentos = await getAll('recebimentos');
        
        // Calculate stats
        const stats = calculateStats(imoveis, despesas, recebimentos);
        updateDashboardStats(stats);
        
        // Update sidebar patrimonio
        const sidebarPatrimonio = document.getElementById('sidebarPatrimonio');
        if (sidebarPatrimonio) {
            sidebarPatrimonio.textContent = formatCurrency(stats.patrimonioTotal);
        }
        
        // Render recent imoveis
        renderRecentImoveis(imoveis.slice(0, 3));
        
        // Render charts
        renderDashboardCharts(imoveis, despesas, recebimentos);
        
    } catch (error) {
        console.error('Error loading dashboard:', error);
        showToast('Erro ao carregar dashboard', 'error');
    }
}

function calculateStats(imoveis, despesas, recebimentos) {
    const currentYear = new Date().getFullYear();
    
    // Patrimônio total (valor atual * participação)
    let patrimonioTotal = 0;
    let valorInvestido = 0;
    
    imoveis.forEach(imovel => {
        if (!imovel.deleted_at) {
            const participacao = (imovel.percentual_participacao || 0) / 100;
            patrimonioTotal += (imovel.valor_atual || 0) * participacao;
            valorInvestido += (imovel.valor_pago || 0) * participacao;
        }
    });
    
    // Lucro mensal
    let lucroMensal = 0;
    recebimentos.forEach(rec => {
        if (rec.ativo && rec.periodicidade === 'mensal') {
            lucroMensal += rec.valor_proporcional || 0;
        }
    });
    
    // Despesas mensal (média)
    const despesasAno = despesas.filter(d => d.ano_referencia === currentYear);
    const totalDespesasAno = despesasAno.reduce((sum, d) => sum + (d.valor || 0), 0);
    const despesaMensal = totalDespesasAno / 12;
    
    // Lucro líquido mensal
    const lucroLiquido = lucroMensal - despesaMensal;
    
    // ROI anual
    const lucroAnual = lucroLiquido * 12;
    const roi = valorInvestido > 0 ? (lucroAnual / valorInvestido) * 100 : 0;
    
    // Variação patrimonial
    const variacaoPatrimonio = valorInvestido > 0 ? ((patrimonioTotal - valorInvestido) / valorInvestido) * 100 : 0;
    
    return {
        patrimonioTotal,
        valorInvestido,
        lucroMensal: lucroLiquido,
        roi,
        totalImoveis: imoveis.filter(i => !i.deleted_at).length,
        variacaoPatrimonio,
        totalRecebimentos: lucroMensal,
        totalDespesas: despesaMensal
    };
}

function updateDashboardStats(stats) {
    // Update stat cards
    const statPatrimonio = document.getElementById('statPatrimonio');
    const statLucro = document.getElementById('statLucro');
    const statROI = document.getElementById('statROI');
    const statImoveis = document.getElementById('statImoveis');
    const statPatrimonioVariacao = document.getElementById('statPatrimonioVariacao');
    const statLucroVariacao = document.getElementById('statLucroVariacao');
    
    if (statPatrimonio) statPatrimonio.textContent = formatCurrency(stats.patrimonioTotal);
    if (statLucro) statLucro.textContent = formatCurrency(stats.lucroMensal);
    if (statROI) statROI.textContent = formatPercent(stats.roi);
    if (statImoveis) statImoveis.textContent = stats.totalImoveis;
    
    if (statPatrimonioVariacao) {
        const variacao = stats.variacaoPatrimonio;
        statPatrimonioVariacao.textContent = (variacao >= 0 ? '+' : '') + formatPercent(variacao);
        statPatrimonioVariacao.className = `text-sm font-medium ${variacao >= 0 ? 'text-emerald-400' : 'text-red-400'}`;
    }
    
    if (statLucroVariacao) {
        const lucroPositivo = stats.lucroMensal >= 0;
        statLucroVariacao.textContent = lucroPositivo ? 'Ativo' : 'Negativo';
        statLucroVariacao.className = `text-sm font-medium ${lucroPositivo ? 'text-emerald-400' : 'text-red-400'}`;
    }
}

function renderRecentImoveis(imoveis) {
    const container = document.getElementById('dashboardRecentImoveis');
    if (!container) return;
    
    if (imoveis.length === 0) {
        container.innerHTML = '<p class="text-gray-500 col-span-full">Nenhum imóvel cadastrado</p>';
        return;
    }
    
    container.innerHTML = imoveis.map(imovel => {
        const participacao = imovel.percentual_participacao || 0;
        const valorParte = (imovel.valor_atual || 0) * (participacao / 100);
        
        return `
            <div class="bg-primary-800/50 rounded-lg p-4 border border-primary-700 hover:border-primary-500 transition-colors cursor-pointer" onclick="showView('imovel-detail', {id: '${imovel.id}'})">
                <h4 class="font-semibold text-white mb-1">${imovel.nome}</h4>
                <p class="text-sm text-gray-400 mb-2">${imovel.localizacao?.cidade || ''}/${imovel.localizacao?.estado || ''}</p>
                <div class="flex justify-between items-center">
                    <span class="text-primary-400 font-medium">${formatCurrency(valorParte)}</span>
                    <span class="text-xs bg-primary-900 px-2 py-1 rounded text-gray-300">${participacao}%</span>
                </div>
            </div>
        `;
    }).join('');
    
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

// Charts
function renderDashboardCharts(imoveis, despesas, recebimentos) {
    // Destroy existing charts
    if (charts.patrimonio) charts.patrimonio.destroy();
    if (charts.fluxo) charts.fluxo.destroy();
    
    // Prepare data for patrimonio evolution
    const patrimonioData = imoveis.filter(i => !i.deleted_at).map(i => (i.valor_atual || 0) * ((i.percentual_participacao || 0) / 100));
    const patrimonioLabels = imoveis.filter(i => !i.deleted_at).map(i => i.nome);
    
    const ctx1 = document.getElementById('chartPatrimonio');
    if (ctx1) {
        charts.patrimonio = new Chart(ctx1, {
            type: 'doughnut',
            data: {
                labels: patrimonioLabels.length > 0 ? patrimonioLabels : ['Sem dados'],
                datasets: [{
                    data: patrimonioData.length > 0 ? patrimonioData : [1],
                    backgroundColor: [
                        '#3B82F6', '#2F68C5', '#234E94', '#183462', '#60A5FA', '#93C5FD', '#BFDBFE', '#0C1A31'
                    ],
                    borderWidth: 0
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        position: 'bottom',
                        labels: { color: '#9CA3AF', padding: 10, font: { size: 11 } }
                    }
                }
            }
        });
    }
    
    // Fluxo de caixa (last 6 months simulation)
    const months = [];
    const fluxoData = [];
    const currentDate = new Date();
    
    for (let i = 5; i >= 0; i--) {
        const d = new Date(currentDate.getFullYear(), currentDate.getMonth() - i, 1);
        months.push(d.toLocaleDateString('pt-BR', { month: 'short', year: '2-digit' }));
        
        let receitas = 0;
        let despesasMes = 0;
        
        recebimentos.forEach(r => {
            if (r.ativo && r.periodicidade === 'mensal') {
                receitas += r.valor_proporcional || 0;
            }
        });
        
        despesasMes = despesas.reduce((sum, d_item) => sum + ((d_item.valor || 0) / 12), 0);
        
        fluxoData.push(receitas - despesasMes);
    }
    
    const ctx2 = document.getElementById('chartFluxo');
    if (ctx2) {
        charts.fluxo = new Chart(ctx2, {
            type: 'bar',
            data: {
                labels: months,
                datasets: [{
                    label: 'Fluxo de Caixa (R$)',
                    data: fluxoData,
                    backgroundColor: fluxoData.map(v => v >= 0 ? '#10B981' : '#EF4444'),
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false }
                },
                scales: {
                    y: {
                        ticks: { color: '#9CA3AF' },
                        grid: { color: '#1E293B' }
                    },
                    x: {
                        ticks: { color: '#9CA3AF' },
                        grid: { display: false }
                    }
                }
            }
        });
    }
}

// Imoveis Management
async function loadImoveis(filters = {}) {
    try {
        let imoveis = await getAll('imoveis');
        
        // Filter out soft deleted
        imoveis = imoveis.filter(i => !i.deleted_at);
        
        // Apply filters
        if (filters.nome) {
            imoveis = imoveis.filter(i => i.nome.toLowerCase().includes(filters.nome.toLowerCase()));
        }
        
        if (filters.cidade) {
            imoveis = imoveis.filter(i => i.localizacao?.cidade === filters.cidade);
        }
        
        // Apply sorting
        if (filters.ordem === 'valor') {
            imoveis.sort((a, b) => (b.valor_atual || 0) - (a.valor_atual || 0));
        } else if (filters.ordem === 'data') {
            imoveis.sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
        } else if (filters.ordem === 'lucro') {
            // Would need to calculate lucro for each, simplified here
            imoveis.sort((a, b) => (b.valor_atual || 0) - (a.valor_atual || 0));
        } else {
            imoveis.sort((a, b) => a.nome.localeCompare(b.nome));
        }
        
        renderImoveis(imoveis);
        updateCityFilter(imoveis);
        
    } catch (error) {
        console.error('Error loading imoveis:', error);
        showToast('Erro ao carregar imóveis', 'error');
    }
}

function renderImoveis(imoveis) {
    const grid = document.getElementById('imoveisGrid');
    const emptyState = document.getElementById('emptyState');
    
    if (!grid) return;
    
    if (imoveis.length === 0) {
        grid.innerHTML = '';
        if (emptyState) emptyState.classList.remove('hidden');
        return;
    }
    
    if (emptyState) emptyState.classList.add('hidden');
    
    grid.innerHTML = imoveis.map(imovel => {
        const participacao = imovel.percentual_participacao || 0;
        const valorParte = (imovel.valor_atual || 0) * (participacao / 100);
        const valorInvestido = (imovel.valor_pago || 0) * (participacao / 100);
        const valorizacao = valorInvestido > 0 ? ((valorParte - valorInvestido) / valorInvestido) * 100 : 0;
        
        return `
            <div class="bg-primary-800 rounded-xl p-6 border border-primary-700 shadow-lg hover-card group cursor-pointer" onclick="showView('imovel-detail', {id: '${imovel.id}'})">
                <div class="flex justify-between items-start mb-4">
                    <div>
                        <h3 class="font-bold text-white text-lg mb-1">${imovel.nome}</h3>
                        <p class="text-sm text-gray-400">${imovel.localizacao?.cidade || ''}/${imovel.localizacao?.estado || ''}</p>
                    </div>
                    <span class="bg-primary-900 text-primary-400 px-2 py-1 rounded text-xs font-medium">${participacao}%</span>
                </div>
                
                <div class="space-y-2 mb-4">
                    <div class="flex justify-between text-sm">
                        <span class="text-gray-400">Valor Atual:</span>
                        <span class="text-white font-medium">${formatCurrency(imovel.valor_atual || 0)}</span>
                    </div>
                    <div class="flex justify-between text-sm">
                        <span class="text-gray-400">Sua Parte:</span>
                        <span class="text-primary-400 font-medium">${formatCurrency(valorParte)}</span>
                    </div>
                </div>
                
                <div class="pt-4 border-t border-primary-700 flex justify-between items-center">
                    <span class="text-xs text-gray-500">Valorização</span>
                    <span class="text-sm font-medium ${valorizacao >= 0 ? 'text-emerald-400' : 'text-red-400'}">
                        ${valorizacao >= 0 ? '+' : ''}${formatPercent(valorizacao)}
                    </span>
                </div>
            </div>
        `;
    }).join('');
    
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function updateCityFilter(imoveis) {
    const select = document.getElementById('filtroCidade');
    if (!select) return;
    
    const cidades = [...new Set(imoveis.map(i => i.localizacao?.cidade).filter(Boolean))];
    const currentValue = select.value;
    
    select.innerHTML = '<option value="">Todas</option>' + 
        cidades.map(c => `<option value="${c}">${c}</option>`).join('');
    
    select.value = currentValue;
}

// Imovel Detail
async function loadImovelDetail(id) {
    try {
        const imovel = await getById('imoveis', id);
        if (!imovel || imovel.deleted_at) {
            showToast('Imóvel não encontrado', 'error');
            showView('imoveis');
            return;
        }
        
        // Update header
        const nomeEl = document.getElementById('detailImovelNome');
        const localEl = document.getElementById('detailImovelLocal');
        if (nomeEl) nomeEl.textContent = imovel.nome;
        if (localEl) localEl.textContent = `${imovel.localizacao?.rua || ''}, ${imovel.localizacao?.numero || ''} - ${imovel.localizacao?.cidade || ''}/${imovel.localizacao?.estado || ''}`;
        
        // Update info
        const detailValorPago = document.getElementById('detailValorPago');
        const detailValorAtual = document.getElementById('detailValorAtual');
        const detailParticipacao = document.getElementById('detailParticipacao');
        const detailEscritura = document.getElementById('detailEscritura');
        const detailEndereco = document.getElementById('detailEndereco');
        const detailObservacoes = document.getElementById('detailObservacoes');
        
        if (detailValorPago) detailValorPago.textContent = formatCurrency(imovel.valor_pago || 0);
        if (detailValorAtual) detailValorAtual.textContent = formatCurrency(imovel.valor_atual || 0);
        if (detailParticipacao) detailParticipacao.textContent = formatPercent(imovel.percentual_participacao || 0);
        if (detailEscritura) detailEscritura.textContent = imovel.escritura_em_nome_de || '-';
        if (detailEndereco) detailEndereco.textContent = `${imovel.localizacao?.rua || ''}, ${imovel.localizacao?.numero || ''} - ${imovel.localizacao?.cidade || ''}/${imovel.localizacao?.estado || ''}`;
        
        if (imovel.observacoes && detailObservacoes) {
            detailObservacoes.classList.remove('hidden');
            detailObservacoes.querySelector('p:last-child').textContent = imovel.observacoes;
        } else if (detailObservacoes) {
            detailObservacoes.classList.add('hidden');
        }
        
        // Load related data
        const despesas = await getAll('despesas', 'imovel_id', id);
        const recebimentos = await getAll('recebimentos', 'imovel_id', id);
        
        // Store current data for later use
        window.currentImovelData = imovel;
        window.currentImovelDespesas = despesas;
        window.currentImovelRecebimentos = recebimentos;
        
        renderDespesas(despesas, imovel.percentual_participacao);
        renderRecebimentos(recebimentos);
        updateSideStats(imovel, despesas, recebimentos);
        updateResumoTab(imovel, despesas, recebimentos);
        
        // Switch to despesas tab by default
        switchTab('despesas');
        
    } catch (error) {
        console.error('Error loading imovel detail:', error);
        showToast('Erro ao carregar detalhes do imóvel', 'error');
    }
}

function renderDespesas(despesas, percentualParticipacao) {
    const container = document.getElementById('listaDespesas');
    if (!container) return;
    
    if (despesas.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">Nenhuma despesa registrada</p>';
        return;
    }
    
    // Sort by date desc
    despesas.sort((a, b) => new Date(b.data_pagamento || b.created_at) - new Date(a.data_pagamento || a.created_at));
    
    container.innerHTML = despesas.map(d => {
        const proporcao = (percentualParticipacao || 0) / 100;
        const valorProporcional = (d.valor || 0) * proporcao;
        
        return `
            <div class="bg-primary-900 rounded-lg p-3 flex justify-between items-center group">
                <div>
                    <div class="flex items-center gap-2">
                        <span class="font-medium text-white">${d.tipo}</span>
                        ${d.recorrente ? '<span class="text-xs bg-primary-700 text-primary-300 px-2 py-0.5 rounded">Recorrente</span>' : ''}
                    </div>
                    <p class="text-xs text-gray-400">${d.ano_referencia} - ${formatDate(d.data_pagamento)}</p>
                    ${d.observacao ? `<p class="text-xs text-gray-500 mt-1">${d.observacao}</p>` : ''}
                </div>
                <div class="text-right">
                    <p class="font-medium text-red-400">${formatCurrency(d.valor || 0)}</p>
                    <p class="text-xs text-gray-400">Sua parte: ${formatCurrency(valorProporcional)}</p>
                </div>
                <button onclick="confirmDeleteDespesa('${d.id}')" class="ml-2 p-1 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                    <i data-lucide="trash-2" class="w-4 h-4"></i>
                </button>
            </div>
        `;
    }).join('');
    
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function renderRecebimentos(recebimentos) {
    const container = document.getElementById('listaRecebimentos');
    if (!container) return;
    
    if (recebimentos.length === 0) {
        container.innerHTML = '<p class="text-gray-500 text-center py-4">Nenhum recebimento registrado</p>';
        return;
    }
    
    recebimentos.sort((a, b) => new Date(b.data_inicio) - new Date(a.data_inicio));
    
    container.innerHTML = recebimentos.map(r => `
        <div class="bg-primary-900 rounded-lg p-3 flex justify-between items-center group">
            <div>
                <div class="flex items-center gap-2">
                    <span class="font-medium text-white">${r.tipo}</span>
                    <span class="text-xs ${r.ativo ? 'bg-emerald-900/50 text-emerald-400' : 'bg-gray-700 text-gray-400'} px-2 py-0.5 rounded">
                        ${r.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                </div>
                <p class="text-xs text-gray-400">${r.periodicidade} - Início: ${formatDate(r.data_inicio)}</p>
            </div>
            <div class="text-right">
                <p class="font-medium text-emerald-400">${formatCurrency(r.valor_total || 0)}</p>
                <p class="text-xs text-gray-400">Sua parte: ${formatCurrency(r.valor_proporcional || 0)}</p>
            </div>
            <button onclick="confirmDeleteRecebimento('${r.id}')" class="ml-2 p-1 text-gray-500 hover:text-red-400 opacity-0 group-hover:opacity-100 transition-opacity">
                <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
        </div>
    `).join('');
    
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function updateSideStats(imovel, despesas, recebimentos) {
    const valorizacao = calcularValorizacao(imovel.valor_atual, imovel.valor_pago);
    const participacao = (imovel.percentual_participacao || 0) / 100;
    const partePatrimonio = (imovel.valor_atual || 0) * participacao;
    
    const sideValorizacao = document.getElementById('sideValorizacao');
    const sidePartePatrimonio = document.getElementById('sidePartePatrimonio');
    const barValorizacao = document.getElementById('barValorizacao');
    const barPartePatrimonio = document.getElementById('barPartePatrimonio');
    
    if (sideValorizacao) sideValorizacao.textContent = (valorizacao >= 0 ? '+' : '') + formatPercent(valorizacao);
    if (sidePartePatrimonio) sidePartePatrimonio.textContent = formatCurrency(partePatrimonio);
    if (barValorizacao) {
        barValorizacao.style.width = Math.min(Math.abs(valorizacao), 100) + '%';
        barValorizacao.className = `h-2 rounded-full ${valorizacao >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`;
    }
    if (barPartePatrimonio) {
        barPartePatrimonio.style.width = (participacao * 100) + '%';
    }
    
    // Próximos vencimentos (despesas do próximo mês)
    const proximasDespesas = despesas.filter(d => {
        if (!d.data_pagamento) return false;
        const dataPag = new Date(d.data_pagamento);
        const hoje = new Date();
        const diffMeses = (dataPag.getFullYear() - hoje.getFullYear()) * 12 + (dataPag.getMonth() - hoje.getMonth());
        return diffMeses >= 0 && diffMeses <= 1;
    });
    
    const vencimentosContainer = document.getElementById('proximosVencimentos');
    if (vencimentosContainer) {
        if (proximasDespesas.length === 0) {
            vencimentosContainer.innerHTML = '<p class="text-gray-500 text-sm">Nenhuma despesa próxima</p>';
        } else {
            vencimentosContainer.innerHTML = proximasDespesas.map(d => `
                <div class="flex justify-between items-center text-sm">
                    <span class="text-gray-300">${d.tipo}</span>
                    <span class="text-red-400">${formatCurrency(d.valor || 0)}</span>
                </div>
            `).join('');
        }
    }
}

function updateResumoTab(imovel, despesas, recebimentos) {
    const currentYear = new Date().getFullYear();
    const participacao = (imovel.percentual_participacao || 0) / 100;
    
    // Recebimentos anuais
    const recebAno = recebimentos
        .filter(r => r.ativo)
        .reduce((sum, r) => {
            if (r.periodicidade === 'mensal') {
                return sum + ((r.valor_proporcional || 0) * 12);
            } else if (r.periodicidade === 'anual') {
                return sum + (r.valor_proporcional || 0);
            }
            return sum;
        }, 0);
    
    // Despesas anuais
    const despAno = despesas
        .filter(d => d.ano_referencia === currentYear)
        .reduce((sum, d) => sum + ((d.valor || 0) * participacao), 0);
    
    const lucroAno = recebAno - despAno;
    const roi = calcularROI(lucroAno, (imovel.valor_pago || 0) * participacao);
    
    const resumoTotalRecebimentos = document.getElementById('resumoTotalRecebimentos');
    const resumoTotalDespesas = document.getElementById('resumoTotalDespesas');
    const resumoLucroAnual = document.getElementById('resumoLucroAnual');
    const resumoROI = document.getElementById('resumoROI');
    const resumoBarra = document.getElementById('resumoBarra');
    
    if (resumoTotalRecebimentos) resumoTotalRecebimentos.textContent = formatCurrency(recebAno);
    if (resumoTotalDespesas) resumoTotalDespesas.textContent = formatCurrency(despAno);
    if (resumoLucroAnual) {
        resumoLucroAnual.textContent = formatCurrency(lucroAno);
        resumoLucroAnual.className = `text-2xl font-bold ${lucroAno >= 0 ? 'text-emerald-400' : 'text-red-400'}`;
    }
    if (resumoROI) resumoROI.textContent = `ROI: ${formatPercent(roi)}`;
    
    if (resumoBarra) {
        const percentual = Math.min(Math.abs(lucroAno) / Math.max(recebAno, 1) * 100, 100);
        resumoBarra.style.width = percentual + '%';
        resumoBarra.className = `h-2 rounded-full transition-all ${lucroAno >= 0 ? 'bg-emerald-500' : 'bg-red-500'}`;
    }
    
    // Chart for imovel detail
    renderImovelChart(despesas, recebimentos, currentYear);
}

function renderImovelChart(despesas, recebimentos, ano) {
    const ctx = document.getElementById('chartImovelDetalhe');
    if (!ctx) return;
    
    if (charts.imovelDetail) charts.imovelDetail.destroy();
    
    // Simplified monthly data
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const dadosReceitas = new Array(12).fill(0);
    const dadosDespesas = new Array(12).fill(0);
    
    // Calculate monthly values
    recebimentos.forEach(r => {
        if (r.ativo && r.periodicidade === 'mensal') {
            const valorMensal = r.valor_proporcional || 0;
            for (let i = 0; i < 12; i++) {
                dadosReceitas[i] += valorMensal;
            }
        }
    });
    
    despesas.forEach(d => {
        if (d.ano_referencia === ano && d.data_pagamento) {
            const mes = new Date(d.data_pagamento).getMonth();
            if (mes >= 0 && mes < 12) {
                dadosDespesas[mes] += (d.valor || 0);
            }
        }
    });
    
    charts.imovelDetail = new Chart(ctx, {
        type: 'line',
        data: {
            labels: meses,
            datasets: [
                {
                    label: 'Receitas',
                    data: dadosReceitas,
                    borderColor: '#10B981',
                    backgroundColor: 'rgba(16, 185, 129, 0.1)',
                    fill: true,
                    tension: 0.4
                },
                {
                    label: 'Despesas',
                    data: dadosDespesas,
                    borderColor: '#EF4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.1)',
                    fill: true,
                    tension: 0.4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: '#9CA3AF' }
                }
            },
            scales: {
                y: {
                    ticks: { color: '#9CA3AF' },
                    grid: { color: '#1E293B' }
                },
                x: {
                    ticks: { color: '#9CA3AF' },
                    grid: { display: false }
                }
            }
        }
    });
}

function switchTab(tabName) {
    // Update tab buttons
    ['despesas', 'recebimentos', 'resumo'].forEach(tab => {
        const btn = document.getElementById(`tab-${tab}`);
        const content = document.getElementById(`content-${tab}`);
        
        if (btn) {
            if (tab === tabName) {
                btn.classList.add('text-white', 'bg-primary-700', 'border-b-2', 'border-primary-400');
                btn.classList.remove('text-gray-400');
            } else {
                btn.classList.remove('text-white', 'bg-primary-700', 'border-b-2', 'border-primary-400');
                btn.classList.add('text-gray-400');
            }
        }
        
        if (content) {
            if (tab === tabName) {
                content.classList.remove('hidden');
            } else {
                content.classList.add('hidden');
            }
        }
    });
}

// CRUD Operations - Imoveis
async function saveImovel() {
    try {
        const id = document.getElementById('imovelId').value;
        const nome = document.getElementById('imovelNome').value;
        const valor_pago = parseFloat(document.getElementById('imovelValorPago').value) || 0;
        const valor_atual = parseFloat(document.getElementById('imovelValorAtual').value) || 0;
        const percentual_participacao = parseFloat(document.getElementById('imovelParticipacao').value) || 0;
        
        const imovel = {
            id: id || generateUUID(),
            nome,
            valor_pago,
            valor_atual,
            percentual_participacao,
            localizacao: {
                rua: document.getElementById('imovelRua').value || '',
                numero: document.getElementById('imovelNumero').value || '',
                cidade: document.getElementById('imovelCidade').value || '',
                estado: document.getElementById('imovelEstado').value || ''
            },
            escritura_em_nome_de: document.getElementById('imovelEscritura').value || '',
            observacoes: document.getElementById('imovelObservacoes').value || ''
        };
        
        await save('imoveis', imovel);
        closeModal('imovel');
        showToast(id ? 'Imóvel atualizado com sucesso!' : 'Imóvel cadastrado com sucesso!', 'success');
        
        // Refresh views
        if (currentView === 'dashboard') {
            await loadDashboard();
        } else if (currentView === 'imoveis') {
            await loadImoveis();
        } else if (currentView === 'imovel-detail' && currentImovelId === id) {
            await loadImovelDetail(id);
        }
        
    } catch (error) {
        console.error('Error saving imovel:', error);
        showToast('Erro ao salvar imóvel', 'error');
    }
}

function editCurrentImovel() {
    if (!window.currentImovelData) return;
    
    const imovel = window.currentImovelData;
    document.getElementById('imovelId').value = imovel.id;
    document.getElementById('imovelNome').value = imovel.nome;
    document.getElementById('imovelValorPago').value = imovel.valor_pago;
    document.getElementById('imovelValorAtual').value = imovel.valor_atual;
    document.getElementById('imovelParticipacao').value = imovel.percentual_participacao;
    document.getElementById('imovelRua').value = imovel.localizacao?.rua || '';
    document.getElementById('imovelNumero').value = imovel.localizacao?.numero || '';
    document.getElementById('imovelCidade').value = imovel.localizacao?.cidade || '';
    document.getElementById('imovelEstado').value = imovel.localizacao?.estado || '';
    document.getElementById('imovelEscritura').value = imovel.escritura_em_nome_de || '';
    document.getElementById('imovelObservacoes').value = imovel.observacoes || '';
    
    document.getElementById('imovelModalTitle').textContent = 'Editar Imóvel';
    openModal('imovel');
}

function deleteCurrentImovel() {
    if (!window.currentImovelData) return;
    
    const imovel = window.currentImovelData;
    
    // Check if has related records
    if (window.currentImovelDespesas?.length > 0 || window.currentImovelRecebimentos?.length > 0) {
        showConfirm(
            'Este imóvel possui despesas e/ou recebimentos vinculados. Deseja realmente excluir? Todos os registros serão removidos.',
            async () => {
                await performDeleteImovel(imovel.id);
            }
        );
    } else {
        showConfirm(
            'Tem certeza que deseja excluir este imóvel?',
            async () => {
                await performDeleteImovel(imovel.id);
            }
        );
    }
}

async function performDeleteImovel(id) {
    try {
        // Delete related records first
        const despesas = await getAll('despesas', 'imovel_id', id);
        const recebimentos = await getAll('recebimentos', 'imovel_id', id);
        
        for (const d of despesas) {
            await remove('despesas', d.id);
        }
        for (const r of recebimentos) {
            await remove('recebimentos', r.id);
        }
        
        // Delete imovel
        await remove('imoveis', id);
        
        showToast('Imóvel excluído com sucesso', 'success');
        showView('imoveis');
        await loadImoveis();
        
    } catch (error) {
        console.error('Error deleting imovel:', error);
        showToast('Erro ao excluir imóvel', 'error');
    }
}

// CRUD Operations - Despesas
async function saveDespesa() {
    try {
        const id = document.getElementById('despesaId').value;
        const imovel_id = currentImovelId;
        
        if (!imovel_id) {
            showToast('Erro: ID do imóvel não encontrado', 'error');
            return;
        }
        
        const valor = parseFloat(document.getElementById('despesaValor').value) || 0;
        const ano = parseInt(document.getElementById('despesaAno').value) || new Date().getFullYear();
        
        const despesa = {
            id: id || generateUUID(),
            imovel_id,
            tipo: document.getElementById('despesaTipo').value,
            categoria: document.getElementById('despesaCategoria').value || '',
            valor,
            ano_referencia: ano,
            data_pagamento: document.getElementById('despesaData').value || null,
            recorrente: document.getElementById('despesaRecorrente').checked,
            observacao: document.getElementById('despesaObservacao').value || ''
        };
        
        await save('despesas', despesa);
        closeModal('despesa');
        showToast(id ? 'Despesa atualizada!' : 'Despesa adicionada!', 'success');
        
        // Refresh detail view
        await loadImovelDetail(imovel_id);
        
        // If recorrente, generate for next years
        if (!id && despesa.recorrente) {
            generateRecorrentDespesas(despesa);
        }
        
    } catch (error) {
        console.error('Error saving despesa:', error);
        showToast('Erro ao salvar despesa', 'error');
    }
}

async function generateRecorrentDespesas(baseDespesa) {
    const currentYear = new Date().getFullYear();
    // Generate for next 2 years
    for (let i = 1; i <= 2; i++) {
        const newDespesa = {
            ...baseDespesa,
            id: generateUUID(),
            ano_referencia: currentYear + i,
            data_pagamento: null // Reset payment date
        };
        await save('despesas', newDespesa);
    }
}

function confirmDeleteDespesa(id) {
    showConfirm('Tem certeza que deseja excluir esta despesa?', async () => {
        try {
            await remove('despesas', id);
            showToast('Despesa excluída', 'success');
            if (currentImovelId) {
                await loadImovelDetail(currentImovelId);
            }
        } catch (error) {
            console.error('Error deleting despesa:', error);
            showToast('Erro ao excluir despesa', 'error');
        }
    });
}

// CRUD Operations - Recebimentos
async function saveRecebimento() {
    try {
        const id = document.getElementById('recebimentoId').value;
        const imovel_id = currentImovelId;
        
        if (!imovel_id) {
            showToast('Erro: ID do imóvel não encontrado', 'error');
            return;
        }
        
        const valor_total = parseFloat(document.getElementById('recebimentoValor').value) || 0;
        let percentual_participacao = parseFloat(document.getElementById('recebimentoParticipacao').value);
        
        // If not specified, use imovel's percentage
        if (isNaN(percentual_participacao) && window.currentImovelData) {
            percentual_participacao = window.currentImovelData.percentual_participacao;
        }
        
        const valor_proporcional = valor_total * ((percentual_participacao || 0) / 100);
        
        const recebimento = {
            id: id || generateUUID(),
            imovel_id,
            tipo: document.getElementById('recebimentoTipo').value,
            valor_total,
            percentual_participacao: percentual_participacao || 0,
            valor_proporcional,
            periodicidade: document.getElementById('recebimentoPeriodicidade').value,
            data_inicio: document.getElementById('recebimentoInicio').value,
            data_fim: document.getElementById('recebimentoFim').value || null,
            ativo: document.getElementById('recebimentoAtivo').checked,
            observacao: document.getElementById('recebimentoObservacao').value || ''
        };
        
        await save('recebimentos', recebimento);
        closeModal('recebimento');
        showToast(id ? 'Recebimento atualizado!' : 'Recebimento adicionado!', 'success');
        
        // Refresh detail view
        await loadImovelDetail(imovel_id);
        
    } catch (error) {
        console.error('Error saving recebimento:', error);
        showToast('Erro ao salvar recebimento', 'error');
    }
}

function confirmDeleteRecebimento(id) {
    showConfirm('Tem certeza que deseja excluir este recebimento?', async () => {
        try {
            await remove('recebimentos', id);
            showToast('Recebimento excluído', 'success');
            if (currentImovelId) {
                await loadImovelDetail(currentImovelId);
            }
        } catch (error) {
            console.error('Error deleting recebimento:', error);
            showToast('Erro ao excluir recebimento', 'error');
        }
    });
}

// Modal Management
function openModal(modalName) {
    const modal = document.getElementById(`modal-${modalName}`);
    if (modal) {
        modal.classList.remove('hidden');
        modal.classList.add('flex');
        
        // Reset form if opening new imovel modal without ID
        if (modalName === 'imovel' && !document.getElementById('imovelId').value) {
            document.getElementById('imovelForm').reset();
            document.getElementById('imovelId').value = '';
            document.getElementById('imovelModalTitle').textContent = 'Novo Imóvel';
        }
        
        // Set imovel_id for despesa and recebimento
        if (modalName === 'despesa') {
            document.getElementById('despesaImovelId').value = currentImovelId;
            // Set default year
            document.getElementById('despesaAno').value = new Date().getFullYear();
        }
        if (modalName === 'recebimento') {
            document.getElementById('recebimentoImovelId').value = currentImovelId;
            document.getElementById('recebimentoInicio').value = new Date().toISOString().split('T')[0];
        }
        
        // Re-initialize icons
        if (typeof lucide !== 'undefined') {
            lucide.createIcons();
        }
    }
}

function closeModal(modalName) {
    const modal = document.getElementById(`modal-${modalName}`);
    if (modal) {
        modal.classList.add('hidden');
        modal.classList.remove('flex');
        
        // Reset forms
        const form = modal.querySelector('form');
        if (form && modalName !== 'filtros') {
            form.reset();
        }
        if (modalName === 'imovel') {
            document.getElementById('imovelId').value = '';
        }
    }
}

function closeAllModals() {
    ['imovel', 'despesa', 'recebimento', 'filtros', 'confirm'].forEach(closeModal);
}

function openFilterModal() {
    openModal('filtros');
}

// Filter Management
function aplicarFiltros() {
    const nome = document.getElementById('filtroNome').value;
    const cidade = document.getElementById('filtroCidade').value;
    const ordem = document.getElementById('filtroOrdem').value;
    
    currentFilters = { nome, cidade, ordem };
    loadImoveis(currentFilters);
    renderActiveFilters();
    closeModal('filtros');
}

function limparFiltros() {
    currentFilters = {};
    document.getElementById('filtroNome').value = '';
    document.getElementById('filtroCidade').value = '';
    document.getElementById('filtroOrdem').value = 'nome';
    loadImoveis();
    renderActiveFilters();
    closeModal('filtros');
}

function renderActiveFilters() {
    const container = document.getElementById('activeFilters');
    if (!container) return;
    
    const filters = [];
    if (currentFilters.nome) filters.push({ label: `Nome: ${currentFilters.nome}`, type: 'nome' });
    if (currentFilters.cidade) filters.push({ label: `Cidade: ${currentFilters.cidade}`, type: 'cidade' });
    if (currentFilters.ordem && currentFilters.ordem !== 'nome') {
        const ordemLabels = { valor: 'Valor', data: 'Data', lucro: 'Lucro' };
        filters.push({ label: `Ordenar: ${ordemLabels[currentFilters.ordem]}`, type: 'ordem' });
    }
    
    if (filters.length === 0) {
        container.classList.add('hidden');
        return;
    }
    
    container.classList.remove('hidden');
    container.innerHTML = filters.map(f => `
        <span class="inline-flex items-center gap-1 px-3 py-1 bg-primary-700 text-primary-300 rounded-full text-sm">
            ${f.label}
            <button onclick="removeFilter('${f.type}')" class="hover:text-white">
                <i data-lucide="x" class="w-3 h-3"></i>
            </button>
        </span>
    `).join('');
    
    if (typeof lucide !== 'undefined') {
        lucide.createIcons();
    }
}

function removeFilter(type) {
    if (type === 'nome') currentFilters.nome = '';
    if (type === 'cidade') currentFilters.cidade = '';
    if (type === 'ordem') currentFilters.ordem = 'nome';
    loadImoveis(currentFilters);
    renderActiveFilters();
}

// Import/Export
function setupExportSelect() {
    const select = document.getElementById('exportImovelSelect');
    if (!select) return;
    
    getAll('imoveis').then(imoveis => {
        const currentValue = select.value;
        select.innerHTML = '<option value="">Selecione um imóvel...</option>' +
            imoveis.filter(i => !i.deleted_at).map(i => 
                `<option value="${i.id}">${i.nome}</option>`
            ).join('');
        select.value = currentValue;
    });
}

function populateAnoSelect() {
    const select = document.getElementById('relatorioAno');
    if (!select) return;
    
    const currentYear = new Date().getFullYear();
    let options = '';
    for (let i = currentYear; i >= currentYear - 5; i--) {
        options += `<option value="${i}">${i}</option>`;
    }
    select.innerHTML = options;
}

async function importData() {
    const fileInput = document.getElementById('importFile');
    const format = document.getElementById('importFormat').value;
    const mode = document.getElementById('importMode').value;
    
    if (!fileInput.files.length) {
        showToast('Selecione um arquivo', 'warning');
        return;
    }
    
    const file = fileInput.files[0];
    const reader = new FileReader();
    
    reader.onload = async (e) => {
        try {
            const content = e.target.result;
            
            if (format === 'json') {
                const data = JSON.parse(content);
                
                // Validação básica do schema
                if (!data.imoveis || !Array.isArray(data.imoveis)) {
                    throw new Error('Arquivo JSON inválido: estrutura incorreta');
                }
                
                // Confirmação se for substituir tudo
                if (mode === 'replace') {
                    const confirmMsg = `⚠️ Isso vai APAGAR todos os ${(await getAll('imoveis')).length} imóveis atuais e substituir pelo backup de ${data.exportDate ? new Date(data.exportDate).toLocaleDateString('pt-BR') : 'data desconhecida'}. Continuar?`;
                    
                    if (!confirm(confirmMsg)) {
                        fileInput.value = '';
                        return;
                    }
                }
                
                await importAllData(data, mode);
                
                // Contagem para feedback
                const imoveisCount = data.imoveis?.length || 0;
                const despesasCount = data.despesas?.length || 0;
                const recebimentosCount = data.recebimentos?.length || 0;
                
                showToast(`✅ Importado: ${imoveisCount} imóveis, ${despesasCount} despesas, ${recebimentosCount} recebimentos`, 'success');
                
            } else {
                // CSV import
                const csvData = parseCSV(content);
                await importCSVData(csvData, mode);
                showToast('Dados CSV importados com sucesso!', 'success');
            }
            
            fileInput.value = '';
            
            // Atualização completa da UI
            await refreshAllData();
            
        } catch (error) {
            console.error('Import error:', error);
            showToast('❌ Erro ao importar: ' + error.message, 'error');
            fileInput.value = '';
        }
    };
    
    reader.onerror = () => {
        showToast('❌ Erro ao ler o arquivo', 'error');
    };
    
    reader.readAsText(file);
}

// Função auxiliar para atualizar todos os dados na UI
async function refreshAllData() {
    // Atualiza selects
    setupExportSelect();
    populateAnoSelect();
    
    // Atualiza views
    if (currentView === 'dashboard') {
        await loadDashboard();
    } else if (currentView === 'imoveis') {
        await loadImoveis();
    } else if (currentView === 'imovel-detail' && currentImovelId) {
        await loadImovelDetail(currentImovelId);
    }
    
    // Atualiza sidebar
    const imoveis = await getAll('imoveis');
    const stats = calculateStats(imoveis, await getAll('despesas'), await getAll('recebimentos'));
    const sidebarPatrimonio = document.getElementById('sidebarPatrimonio');
    if (sidebarPatrimonio) {
        sidebarPatrimonio.textContent = formatCurrency(stats.patrimonioTotal);
    }
}

async function importCSVData(csvData, mode) {
    if (mode === 'replace') {
        await clearAllData();
    }
    
    // Group by type based on columns
    for (const row of csvData) {
        if (row.valor_pago !== undefined || row.valor_atual !== undefined) {
            // It's an imovel
            const imovel = {
                id: row.id || generateUUID(),
                nome: row.nome,
                valor_pago: parseFloat(row.valor_pago) || 0,
                valor_atual: parseFloat(row.valor_atual) || 0,
                percentual_participacao: parseFloat(row.percentual_participacao) || 0,
                localizacao: typeof row.localizacao === 'string' ? JSON.parse(row.localizacao) : (row.localizacao || {}),
                escritura_em_nome_de: row.escritura_em_nome_de || '',
                observacoes: row.observacoes || ''
            };
            await save('imoveis', imovel);
        } else if (row.imovel_id && row.ano_referencia !== undefined) {
            // It's a despesa
            const despesa = {
                id: row.id || generateUUID(),
                imovel_id: row.imovel_id,
                tipo: row.tipo,
                categoria: row.categoria || '',
                valor: parseFloat(row.valor) || 0,
                ano_referencia: parseInt(row.ano_referencia),
                data_pagamento: row.data_pagamento || null,
                recorrente: row.recorrente === 'true' || row.recorrente === true,
                observacao: row.observacao || ''
            };
            await save('despesas', despesa);
        } else if (row.imovel_id && row.valor_total !== undefined) {
            // It's a recebimento
            const recebimento = {
                id: row.id || generateUUID(),
                imovel_id: row.imovel_id,
                tipo: row.tipo,
                valor_total: parseFloat(row.valor_total) || 0,
                percentual_participacao: parseFloat(row.percentual_participacao) || 0,
                valor_proporcional: parseFloat(row.valor_proporcional) || 0,
                periodicidade: row.periodicidade || 'mensal',
                data_inicio: row.data_inicio,
                data_fim: row.data_fim || null,
                ativo: row.ativo === 'true' || row.ativo === true || row.ativo === undefined,
                observacao: row.observacao || ''
            };
            await save('recebimentos', recebimento);
        }
    }
}

async function exportData(type) {
    try {
        if (type === 'json') {
            const data = await exportAllData();
            const json = JSON.stringify(data, null, 2);
            downloadFile(json, `backup_imopro_${new Date().toISOString().split('T')[0]}.json`, 'application/json');
            showToast('Backup exportado!', 'success');
            
        } else if (type === 'csv-global') {
            const imoveis = await getAll('imoveis');
            const despesas = await getAll('despesas');
            const recebimentos = await getAll('recebimentos');
            
            // Export imoveis
            const csvImoveis = generateCSV(imoveis.filter(i => !i.deleted_at));
            downloadFile(csvImoveis, `imoveis_${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
            
            // Export despesas
            const csvDespesas = generateCSV(despesas);
            downloadFile(csvDespesas, `despesas_${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
            
            // Export recebimentos
            const csvRecebimentos = generateCSV(recebimentos);
            downloadFile(csvRecebimentos, `recebimentos_${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
            
            showToast('CSVs exportados!', 'success');
            
        } else if (type === 'csv-imovel') {
            const imovelId = document.getElementById('exportImovelSelect').value;
            if (!imovelId) {
                showToast('Selecione um imóvel', 'warning');
                return;
            }
            
            const imovel = await getById('imoveis', imovelId);
            const despesas = await getAll('despesas', 'imovel_id', imovelId);
            const recebimentos = await getAll('recebimentos', 'imovel_id', imovelId);
            
            const data = {
                imovel: [imovel],
                despesas,
                recebimentos
            };
            
            const csv = generateCSV([...despesas, ...recebimentos].map(r => ({
                ...r,
                imovel_nome: imovel.nome
            })));
            
            downloadFile(csv, `${imovel.nome.replace(/\s+/g, '_')}_${new Date().toISOString().split('T')[0]}.csv`, 'text/csv');
            showToast('CSV do imóvel exportado!', 'success');
        }
    } catch (error) {
        console.error('Export error:', error);
        showToast('Erro ao exportar', 'error');
    }
}

// Reports
async function gerarRelatorioAnual() {
    const ano = parseInt(document.getElementById('relatorioAno').value) || new Date().getFullYear();
    
    try {
        const imoveis = await getAll('imoveis');
        const despesas = await getAll('despesas');
        const recebimentos = await getAll('recebimentos');
        
        let totalReceitas = 0;
        let totalDespesas = 0;
        
        // Calculate totals
        recebimentos.forEach(r => {
            if (r.ativo) {
                if (r.periodicidade === 'mensal') {
                    totalReceitas += (r.valor_proporcional || 0) * 12;
                } else if (r.periodicidade === 'anual') {
                    totalReceitas += r.valor_proporcional || 0;
                }
            }
        });
        
        despesas.forEach(d => {
            if (d.ano_referencia === ano) {
                totalDespesas += d.valor || 0;
            }
        });
        
        const liquido = totalReceitas - totalDespesas;
        
        // Update display
        document.getElementById('relReceitas').textContent = formatCurrency(totalReceitas);
        document.getElementById('relDespesas').textContent = formatCurrency(totalDespesas);
        const liquidoEl = document.getElementById('relLiquido');
        liquidoEl.textContent = formatCurrency(liquido);
        liquidoEl.className = `text-2xl font-bold ${liquido >= 0 ? 'text-emerald-400' : 'text-red-400'}`;
        
        // Chart
        renderRelatorioChart(ano, despesas, recebimentos);
        
    } catch (error) {
        console.error('Error generating report:', error);
        showToast('Erro ao gerar relatório', 'error');
    }
}

function renderRelatorioChart(ano, despesas, recebimentos) {
    const ctx = document.getElementById('chartRelatorio');
    if (!ctx) return;
    
    if (charts.relatorio) charts.relatorio.destroy();
    
    // Monthly breakdown
    const meses = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
    const dadosReceitas = new Array(12).fill(0);
    const dadosDespesas = new Array(12).fill(0);
    
    recebimentos.forEach(r => {
        if (r.ativo && r.periodicidade === 'mensal') {
            const valor = r.valor_proporcional || 0;
            for (let i = 0; i < 12; i++) dadosReceitas[i] += valor;
        }
    });
    
    despesas.forEach(d => {
        if (d.ano_referencia === ano && d.data_pagamento) {
            const mes = new Date(d.data_pagamento).getMonth();
            if (mes >= 0 && mes < 12) dadosDespesas[mes] += (d.valor || 0);
        }
    });
    
    charts.relatorio = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: meses,
            datasets: [
                {
                    label: 'Receitas',
                    data: dadosReceitas,
                    backgroundColor: '#10B981',
                    borderRadius: 4
                },
                {
                    label: 'Despesas',
                    data: dadosDespesas,
                    backgroundColor: '#EF4444',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    labels: { color: '#9CA3AF' }
                }
            },
            scales: {
                y: {
                    ticks: { color: '#9CA3AF' },
                    grid: { color: '#1E293B' }
                },
                x: {
                    ticks: { color: '#9CA3AF' },
                    grid: { display: false }
                }
            }
        }
    });
}

// Confirmation Modal
function showConfirm(message, callback) {
    confirmCallback = callback;
    document.getElementById('confirmMessage').textContent = message;
    document.getElementById('confirmBtn').onclick = () => {
        if (confirmCallback) confirmCallback();
        closeConfirm();
    };
    openModal('confirm');
}

function closeConfirm() {
    closeModal('confirm');
    confirmCallback = null;
}