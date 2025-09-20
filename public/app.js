class NotionTrelloApp {
    constructor() {
        this.currentUser = null;
        this.currentWorkspace = null;
        this.authToken = localStorage.getItem('authToken');
        this.socket = null;
        this.currentSection = 'trello';
        this.currentBoard = null;
        this.mainAppListenersBound = false; // Previne duplicação de event listeners

        this.initializeApp();
    }

    async initializeApp() {
        console.log('Initializing app...');
        
        // Ir direto para o dashboard sem login
        this.currentUser = {
            id: 1,
            email: 'admin@notion-trello.com',
            name: 'Administrator'
        };
        this.currentWorkspace = {
            id: 1,
            name: 'My Workspace',
            slug: 'my-workspace'
        };
        
        this.showMainApp();
        this.initializeSocket();
        this.loadWorkspaceData();
        this.setupEventListeners();
        console.log('App initialization complete');
    }

    async validateToken() {
        try {
            const response = await this.apiCall('/api/auth/profile', 'GET');
            if (response.user) {
                this.currentUser = response.user;
                this.currentWorkspace = response.workspaces[0]; // Use first workspace
                this.showMainApp();
                this.initializeSocket();
                this.loadWorkspaceData();
                return true;
            }
        } catch (error) {
            throw error;
        }
    }

    setupEventListeners() {
        console.log('Setting up main app event listeners...');
        this.setupMainAppEventListeners();
    }

    setupMainAppEventListeners() {
        // Previne duplicação de event listeners
        if (this.mainAppListenersBound) {
            console.log('Main app event listeners already bound, skipping...');
            return;
        }
        
        console.log('Setting up main app event listeners...');
        this.mainAppListenersBound = true;
        
        // Navigation tabs
        document.querySelectorAll('.nav-tab').forEach(tab => {
            tab.addEventListener('click', () => {
                const section = tab.dataset.tab;
                this.switchSection(section);
            });
        });

        // User menu
        const userMenuBtn = document.getElementById('user-menu-btn');
        const userDropdown = document.getElementById('user-dropdown');
        const logoutBtn = document.getElementById('logout-btn');
        
        if (userMenuBtn && userDropdown) {
            userMenuBtn.addEventListener('click', () => {
                userDropdown.classList.toggle('show');
            });
            
            // Close dropdown when clicking outside
            document.addEventListener('click', (e) => {
                if (!userMenuBtn.contains(e.target) && !userDropdown.contains(e.target)) {
                    userDropdown.classList.remove('show');
                }
            });
        }
        
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => this.logout());
        }

        // Create buttons - CRÍTICO: agora configurados após login
        const createBoardBtn = document.getElementById('create-board-btn');
        const createPageBtn = document.getElementById('create-page-btn');
        const createDatabaseBtn = document.getElementById('create-database-btn');
        
        console.log('Create board button found:', !!createBoardBtn);
        console.log('Create page button found:', !!createPageBtn);
        console.log('Create database button found:', !!createDatabaseBtn);
        
        if (createBoardBtn) {
            createBoardBtn.addEventListener('click', () => {
                console.log('Create board button clicked!');
                this.createBoard();
            });
        }
        
        if (createPageBtn) {
            createPageBtn.addEventListener('click', () => {
                console.log('Create page button clicked!');
                this.createPage();
            });
        }
        
        if (createDatabaseBtn) {
            createDatabaseBtn.addEventListener('click', () => {
                console.log('Create database button clicked!');
                this.createDatabase();
            });
        }

        // Board actions
        const closeBoardBtn = document.getElementById('close-board-btn');
        if (closeBoardBtn) {
            closeBoardBtn.addEventListener('click', () => this.closeBoardView());
        }
        
        // Board members and settings buttons
        const boardMembersBtn = document.getElementById('board-members-btn');
        const boardSettingsBtn = document.getElementById('board-settings-btn');
        
        if (boardMembersBtn) {
            boardMembersBtn.addEventListener('click', () => this.showBoardMembers());
            console.log('Board members button event listener added');
        }
        
        if (boardSettingsBtn) {
            boardSettingsBtn.addEventListener('click', () => this.showBoardSettings());
            console.log('Board settings button event listener added');
        }
        
        // Add list button
        const addListBtn = document.getElementById('add-list-btn');
        if (addListBtn) {
            addListBtn.addEventListener('click', () => this.addList());
        }
    }

    async handleLogin(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const credentials = {
            email: formData.get('email'),
            password: formData.get('password')
        };

        try {
            const response = await this.apiCall('/api/auth/login', 'POST', credentials);
            
            if (response.user && response.token) {
                this.currentUser = response.user;
                this.authToken = response.token;
                this.currentWorkspace = response.workspaces[0];
                
                localStorage.setItem('authToken', this.authToken);
                
                this.showMainApp();
                this.initializeSocket();
                this.loadWorkspaceData();
                
                this.showNotification('Login realizado com sucesso!', 'success');
            }
        } catch (error) {
            console.error('Login error:', error);
            this.showNotification(error.message || 'Erro ao fazer login', 'error');
        }
    }

    async handleRegister(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const userData = {
            name: formData.get('name'),
            email: formData.get('email'),
            password: formData.get('password')
        };

        try {
            const response = await this.apiCall('/api/auth/register', 'POST', userData);
            
            if (response.user && response.token) {
                this.currentUser = response.user;
                this.authToken = response.token;
                
                localStorage.setItem('authToken', this.authToken);
                
                this.showMainApp();
                this.initializeSocket();
                
                this.showNotification('Conta criada com sucesso!', 'success');
            }
        } catch (error) {
            console.error('Register error:', error);
            this.showNotification(error.message || 'Erro ao criar conta', 'error');
        }
    }

    logout() {
        this.currentUser = null;
        this.currentWorkspace = null;
        this.authToken = null;
        
        localStorage.removeItem('authToken');
        
        if (this.socket) {
            this.socket.disconnect();
            this.socket = null;
        }
        
        this.showLoginScreen();
        this.showNotification('Logout realizado com sucesso', 'success');
    }

    showLoginScreen() {
        document.getElementById('login-screen').style.display = 'flex';
        document.getElementById('register-screen').style.display = 'none';
        document.getElementById('main-app').style.display = 'none';
    }

    showRegisterScreen() {
        document.getElementById('login-screen').style.display = 'none';
        document.getElementById('register-screen').style.display = 'flex';
        document.getElementById('main-app').style.display = 'none';
    }

    showMainApp() {
        document.getElementById('login-screen').style.display = 'none';
        document.getElementById('register-screen').style.display = 'none';
        document.getElementById('main-app').style.display = 'block';
        
        // Update user info
        const userNameEl = document.getElementById('user-name');
        if (userNameEl && this.currentUser) {
            userNameEl.textContent = this.currentUser.name;
        }
        
        // Update workspace selector
        this.updateWorkspaceSelector();
        
        // CORREÇÃO CRÍTICA: Configurar event listeners DEPOIS que a UI principal está visível
        this.setupMainAppEventListeners();
    }

    updateUI() {
        // Sempre mostrar o dashboard
        this.showMainApp();
    }

    initializeSocket() {
        this.socket = io();
        
        this.socket.on('connect', () => {
            console.log('Connected to server');
            if (this.currentWorkspace) {
                this.socket.emit('join-workspace', this.currentWorkspace.id);
            }
        });

        this.socket.on('disconnect', () => {
            console.log('Disconnected from server');
        });

        // Real-time updates
        this.socket.on('board-updated', (board) => {
            this.updateBoardInUI(board);
        });

        this.socket.on('card-updated', (card) => {
            this.updateCardInUI(card);
        });
    }

    switchSection(section) {
        this.currentSection = section;
        
        // Update tab states
        document.querySelectorAll('.nav-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.tab === section);
        });
        
        // Show/hide sections
        document.querySelectorAll('.app-section').forEach(sectionEl => {
            sectionEl.style.display = 'none';
        });
        
        const targetSection = document.getElementById(`${section}-section`);
        if (targetSection) {
            targetSection.style.display = 'block';
        }
        
        // Load section data
        this.loadSectionData(section);
    }

    async loadWorkspaceData() {
        if (!this.currentWorkspace) return;
        
        try {
            // Usar dados mock em vez de API
            this.workspaceData = {
                workspace: this.currentWorkspace,
                boards: [
                    {
                        id: 1,
                        name: '📋 Welcome Board',
                        description: 'Get started with your project management',
                        list_count: 3,
                        card_count: 1
                    },
                    {
                        id: 2,
                        name: '🚀 Projeto Principal',
                        description: 'Desenvolvimento da plataforma',
                        list_count: 4,
                        card_count: 8
                    }
                ],
                pages: [
                    {
                        id: 1,
                        title: '📄 Página de Boas-vindas',
                        content: 'Sua primeira página Notion-style!'
                    },
                    {
                        id: 2,
                        title: '📊 Relatório do Projeto',
                        content: 'Documentação e progresso'
                    }
                ],
                databases: [
                    {
                        id: 1,
                        name: '📊 Base de Dados Principal',
                        description: 'Controle de tarefas e projetos'
                    }
                ]
            };
            
            // Load current section data
            this.loadSectionData(this.currentSection);
            
        } catch (error) {
            console.error('Error loading workspace data:', error);
            this.showNotification('Erro ao carregar dados do workspace', 'error');
        }
    }

    async loadSectionData(section) {
        switch (section) {
            case 'trello':
                this.loadBoards();
                break;
            case 'notion':
                this.loadPages();
                break;
            case 'databases':
                this.loadDatabases();
                break;
        }
    }

    async loadBoards() {
        const container = document.getElementById('boards-container');
        if (!container) return;
        
        try {
            container.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Carregando quadros...</div>';
            
            let boards = [];
            if (this.workspaceData && this.workspaceData.boards) {
                boards = this.workspaceData.boards;
            }
            
            if (boards.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <h3>🎯 Nenhum quadro encontrado</h3>
                        <p>Crie seu primeiro quadro para começar a organizar suas tarefas!</p>
                    </div>
                `;
                return;
            }
            
            const boardsHTML = boards.map(board => `
                <div class="board-card" data-board-id="${board.id}">
                    <h3>${this.escapeHtml(board.name)}</h3>
                    <p>${this.escapeHtml(board.description || 'Sem descrição')}</p>
                    <div class="board-stats">
                        <span><i class="fas fa-list"></i> ${board.list_count || 0} listas</span>
                        <span><i class="fas fa-tasks"></i> ${board.card_count || 0} cartões</span>
                    </div>
                </div>
            `).join('');
            
            container.innerHTML = boardsHTML;
            
            // Add click listeners
            container.querySelectorAll('.board-card').forEach(card => {
                card.addEventListener('click', () => {
                    const boardId = card.dataset.boardId;
                    this.openBoard(boardId);
                });
            });
            
        } catch (error) {
            console.error('Error loading boards:', error);
            container.innerHTML = '<div class="error-state">❌ Erro ao carregar quadros</div>';
        }
    }

    async openBoard(boardId) {
        try {
            const response = await this.apiCall(`/api/boards/${boardId}`, 'GET');
            this.currentBoard = response.board;
            
            // Hide boards grid and show board view
            document.getElementById('boards-container').style.display = 'none';
            document.getElementById('board-view').style.display = 'block';
            
            // Update board title
            document.getElementById('board-title').textContent = this.currentBoard.name;
            
            // Load board lists and cards
            this.renderBoardLists(response.lists || []);
            
            // Join board room for real-time updates
            if (this.socket) {
                this.socket.emit('join-board', boardId);
            }
            
        } catch (error) {
            console.error('Error opening board:', error);
            this.showNotification('Erro ao abrir quadro', 'error');
        }
    }

    closeBoardView() {
        document.getElementById('boards-container').style.display = 'grid';
        document.getElementById('board-view').style.display = 'none';
        this.currentBoard = null;
    }

    renderBoardLists(lists) {
        const container = document.getElementById('lists-container');
        if (!container) return;
        
        const listsHTML = lists.map(list => `
            <div class="board-list" data-list-id="${list.id}">
                <div class="list-header">
                    <h4>${this.escapeHtml(list.name)}</h4>
                    <span class="card-count">${list.cards ? list.cards.length : 0}</span>
                </div>
                <div class="list-cards">
                    ${list.cards ? list.cards.map(card => `
                        <div class="board-card-item" data-card-id="${card.id}">
                            <div class="card-content">
                                <h5>${this.escapeHtml(card.name)}</h5>
                                ${card.description ? `<p>${this.escapeHtml(card.description.substring(0, 100))}</p>` : ''}
                            </div>
                        </div>
                    `).join('') : ''}
                </div>
                <button class="add-card-btn">
                    <i class="fas fa-plus"></i> Adicionar cartão
                </button>
            </div>
        `).join('');
        
        container.innerHTML = listsHTML;
        
        // Add event listeners for dynamically created buttons
        this.setupDynamicEventListeners();
    }

    async loadPages() {
        const container = document.getElementById('pages-tree');
        if (!container) return;
        
        try {
            container.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Carregando páginas...</div>';
            
            let pages = [];
            if (this.workspaceData && this.workspaceData.pages) {
                pages = this.workspaceData.pages;
            }
            
            if (pages.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <h3>📄 Nenhuma página encontrada</h3>
                        <p>Crie sua primeira página para começar a organizar suas ideias!</p>
                    </div>
                `;
                return;
            }
            
            const pagesHTML = pages.map(page => `
                <div class="page-item" data-page-id="${page.id}">
                    <i class="fas fa-file-alt"></i>
                    <span>${this.escapeHtml(page.title)}</span>
                </div>
            `).join('');
            
            container.innerHTML = pagesHTML;
            
        } catch (error) {
            console.error('Error loading pages:', error);
            container.innerHTML = '<div class="error-state">❌ Erro ao carregar páginas</div>';
        }
    }

    async loadDatabases() {
        const container = document.getElementById('databases-container');
        if (!container) return;
        
        try {
            container.innerHTML = '<div class="loading-state"><i class="fas fa-spinner fa-spin"></i> Carregando bancos de dados...</div>';
            
            let databases = [];
            if (this.workspaceData && this.workspaceData.databases) {
                databases = this.workspaceData.databases;
            }
            
            if (databases.length === 0) {
                container.innerHTML = `
                    <div class="empty-state">
                        <h3>🗄️ Nenhum banco de dados encontrado</h3>
                        <p>Crie seu primeiro banco de dados para organizar informações estruturadas!</p>
                    </div>
                `;
                return;
            }
            
            const databasesHTML = databases.map(db => `
                <div class="database-card" data-database-id="${db.id}">
                    <h3>${this.escapeHtml(db.title)}</h3>
                    <p>${this.escapeHtml(db.description || 'Sem descrição')}</p>
                    <div class="database-stats">
                        <span><i class="fas fa-table"></i> ${db.entry_count || 0} entradas</span>
                    </div>
                </div>
            `).join('');
            
            container.innerHTML = databasesHTML;
            
        } catch (error) {
            console.error('Error loading databases:', error);
            container.innerHTML = '<div class="error-state">❌ Erro ao carregar bancos de dados</div>';
        }
    }

    async createBoard() {
        const name = prompt('Nome do novo quadro:');
        if (!name) return;
        
        try {
            const response = await this.apiCall('/api/boards', 'POST', {
                name,
                workspace_id: this.currentWorkspace.id
            });
            
            if (response.board) {
                this.showNotification('Quadro criado com sucesso!', 'success');
                // Atualizar UI sem refresh da página
                await this.loadBoards();
                // Abrir o novo quadro automaticamente
                this.openBoard(response.board.id);
            }
        } catch (error) {
            console.error('Error creating board:', error);
            this.showNotification('Erro ao criar quadro', 'error');
        }
    }

    async createPage() {
        const title = prompt('Título da nova página:');
        if (!title) return;
        
        try {
            const response = await this.apiCall('/api/pages', 'POST', {
                title,
                workspace_id: this.currentWorkspace.id
            });
            
            if (response.page) {
                this.showNotification('Página criada com sucesso!', 'success');
                // Atualizar UI sem refresh da página
                await this.loadPages();
                // Ir para a seção de páginas se não estiver lá
                if (this.currentSection !== 'notion') {
                    this.switchSection('notion');
                }
            }
        } catch (error) {
            console.error('Error creating page:', error);
            this.showNotification('Erro ao criar página', 'error');
        }
    }

    async createDatabase() {
        const title = prompt('Título do novo banco de dados:');
        if (!title) return;
        
        try {
            const response = await this.apiCall('/api/databases', 'POST', {
                title,
                workspace_id: this.currentWorkspace.id
            });
            
            if (response.database) {
                this.showNotification('Banco de dados criado com sucesso!', 'success');
                // Atualizar UI sem refresh da página
                await this.loadDatabases();
                // Ir para a seção de databases se não estiver lá
                if (this.currentSection !== 'databases') {
                    this.switchSection('databases');
                }
            }
        } catch (error) {
            console.error('Error creating database:', error);
            this.showNotification('Erro ao criar banco de dados', 'error');
        }
    }

    updateWorkspaceSelector() {
        const selector = document.getElementById('workspace-selector');
        if (!selector) return;
        
        if (this.currentWorkspace) {
            selector.innerHTML = `<option value="${this.currentWorkspace.id}">${this.currentWorkspace.name}</option>`;
        }
    }

    async apiCall(endpoint, method = 'GET', data = null) {
        const config = {
            method,
            headers: {
                'Content-Type': 'application/json'
            }
        };
        
        if (this.authToken) {
            config.headers.Authorization = `Bearer ${this.authToken}`;
        }
        
        if (data && method !== 'GET') {
            config.body = JSON.stringify(data);
        }
        
        const response = await fetch(endpoint, config);
        const result = await response.json();
        
        if (!response.ok) {
            throw new Error(result.error || `HTTP ${response.status}`);
        }
        
        return result;
    }

    showNotification(message, type = 'info') {
        // Create notification element
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <i class="fas fa-${type === 'success' ? 'check' : type === 'error' ? 'exclamation-triangle' : 'info'}"></i>
            <span>${message}</span>
        `;
        
        // Add to page
        document.body.appendChild(notification);
        
        // Show animation
        setTimeout(() => notification.classList.add('show'), 100);
        
        // Remove after 3 seconds
        setTimeout(() => {
            notification.classList.remove('show');
            setTimeout(() => document.body.removeChild(notification), 300);
        }, 3000);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    updateBoardInUI(board) {
        // Update board in boards list if visible
        const boardCard = document.querySelector(`[data-board-id="${board.id}"]`);
        if (boardCard) {
            const titleEl = boardCard.querySelector('h3');
            if (titleEl) titleEl.textContent = board.name;
        }
        
        // Update current board if it's open
        if (this.currentBoard && this.currentBoard.id === board.id) {
            document.getElementById('board-title').textContent = board.name;
        }
    }

    updateCardInUI(card) {
        const cardEl = document.querySelector(`[data-card-id="${card.id}"]`);
        if (cardEl) {
            // Update card display
            const titleEl = cardEl.querySelector('h5');
            if (titleEl) titleEl.textContent = card.name;
        }
    }

    // Setup event listeners for dynamically created elements
    setupDynamicEventListeners() {
        // Add card buttons
        document.querySelectorAll('.add-card-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                const listId = btn.closest('.board-list').dataset.listId;
                this.addCard(listId);
            });
        });

        // Card click handlers for editing
        document.querySelectorAll('.board-card-item').forEach(card => {
            card.addEventListener('click', () => {
                const cardId = card.dataset.cardId;
                this.openCardModal(cardId);
            });
        });

        // Setup auto-save for any editable fields
        this.setupAutoSave();
    }

    // Add a new list to the current board
    async addList() {
        if (!this.currentBoard) {
            this.showNotification('Nenhum quadro aberto', 'error');
            return;
        }

        const name = prompt('Nome da nova lista:');
        if (!name || name.trim() === '') return;

        try {
            const response = await this.apiCall(`/api/boards/${this.currentBoard.id}/lists`, 'POST', {
                name: name.trim()
            });

            if (response.list) {
                this.showNotification('Lista criada com sucesso!', 'success');
                // Reload board to show new list
                this.openBoard(this.currentBoard.id);
            }
        } catch (error) {
            console.error('Error creating list:', error);
            this.showNotification('Erro ao criar lista', 'error');
        }
    }

    // Add a new card to a list
    async addCard(listId) {
        if (!this.currentBoard) {
            this.showNotification('Nenhum quadro aberto', 'error');
            return;
        }

        const name = prompt('Nome do novo cartão:');
        if (!name || name.trim() === '') return;

        try {
            const response = await this.apiCall('/api/cards', 'POST', {
                name: name.trim(),
                list_id: listId,
                board_id: this.currentBoard.id
            });

            if (response.card) {
                this.showNotification('Cartão criado com sucesso!', 'success');
                // Reload board to show new card
                this.openBoard(this.currentBoard.id);
            }
        } catch (error) {
            console.error('Error creating card:', error);
            this.showNotification('Erro ao criar cartão', 'error');
        }
    }

    // Open card modal for editing
    async openCardModal(cardId) {
        try {
            const response = await this.apiCall(`/api/cards/${cardId}`, 'GET');
            if (response.card) {
                this.showCardModal(response.card);
            }
        } catch (error) {
            console.error('Error loading card:', error);
            this.showNotification('Erro ao carregar cartão', 'error');
        }
    }

    // Show card editing modal
    showCardModal(card) {
        // Create modal HTML
        const modalHTML = `
            <div class="modal-overlay" id="card-modal-overlay">
                <div class="modal-content">
                    <div class="modal-header">
                        <h3>Editar Cartão</h3>
                        <button class="modal-close" onclick="this.closest('.modal-overlay').remove()">&times;</button>
                    </div>
                    <div class="modal-body">
                        <div class="form-group">
                            <label>Nome do cartão:</label>
                            <input type="text" id="card-name" value="${this.escapeHtml(card.name)}" data-autosave data-id="${card.id}" data-field="name">
                        </div>
                        <div class="form-group">
                            <label>Descrição:</label>
                            <textarea id="card-description" data-autosave data-id="${card.id}" data-field="description">${this.escapeHtml(card.description || '')}</textarea>
                        </div>
                        <div class="form-actions">
                            <button onclick="this.closest('.modal-overlay').remove()" class="btn btn-outline">Fechar</button>
                            <button onclick="window.app.deleteCard(${card.id})" class="btn btn-danger">Deletar</button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        // Add modal to page
        document.body.insertAdjacentHTML('beforeend', modalHTML);
        
        // Setup auto-save for modal fields
        this.setupAutoSave();
    }

    // Delete a card
    async deleteCard(cardId) {
        if (!confirm('Tem certeza que deseja deletar este cartão?')) return;

        try {
            await this.apiCall(`/api/cards/${cardId}`, 'DELETE');
            this.showNotification('Cartão deletado com sucesso!', 'success');
            
            // Close modal and reload board
            document.getElementById('card-modal-overlay')?.remove();
            this.openBoard(this.currentBoard.id);
        } catch (error) {
            console.error('Error deleting card:', error);
            this.showNotification('Erro ao deletar cartão', 'error');
        }
    }

    // Setup auto-save functionality
    setupAutoSave() {
        let saveTimeout;

        document.querySelectorAll('[data-autosave]').forEach(input => {
            // Remove existing listeners to avoid duplicates
            input.removeEventListener('input', this.handleAutoSave);
            
            input.addEventListener('input', (e) => {
                clearTimeout(saveTimeout);
                
                this.showSaveIndicator('saving');
                
                saveTimeout = setTimeout(async () => {
                    const id = input.dataset.id;
                    const field = input.dataset.field;
                    const value = input.value;
                    
                    try {
                        await this.saveField(id, field, value);
                        this.showSaveIndicator('saved');
                    } catch (error) {
                        console.error('Auto-save error:', error);
                        this.showSaveIndicator('error');
                    }
                }, 1000); // Save after 1 second of inactivity
            });
        });
    }

    // Save individual field
    async saveField(id, field, value) {
        try {
            await this.apiCall(`/api/cards/${id}`, 'PUT', {
                [field]: value
            });
        } catch (error) {
            throw error;
        }
    }

    // Show save indicator
    showSaveIndicator(status) {
        // Create or update save indicator
        let indicator = document.getElementById('save-indicator');
        if (!indicator) {
            indicator = document.createElement('div');
            indicator.id = 'save-indicator';
            indicator.style.cssText = `
                position: fixed;
                top: 10px;
                right: 100px;
                padding: 8px 12px;
                border-radius: 4px;
                font-size: 12px;
                z-index: 1001;
                transition: all 0.3s ease;
            `;
            document.body.appendChild(indicator);
        }

        if (status === 'saving') {
            indicator.textContent = '💾 Salvando...';
            indicator.style.backgroundColor = '#f59e0b';
            indicator.style.color = 'white';
        } else if (status === 'saved') {
            indicator.textContent = '✅ Salvo';
            indicator.style.backgroundColor = '#10b981';
            indicator.style.color = 'white';
            
            // Hide after 2 seconds
            setTimeout(() => {
                indicator.style.opacity = '0';
                setTimeout(() => indicator.remove(), 300);
            }, 2000);
        } else if (status === 'error') {
            indicator.textContent = '❌ Erro ao salvar';
            indicator.style.backgroundColor = '#ef4444';
            indicator.style.color = 'white';
            
            // Hide after 3 seconds
            setTimeout(() => {
                indicator.style.opacity = '0';
                setTimeout(() => indicator.remove(), 300);
            }, 3000);
        }
    }

    // Método para mostrar membros do quadro
    showBoardMembers() {
        console.log('Board members button clicked!');
        this.showNotification('Funcionalidade de membros em desenvolvimento', 'info');
        // TODO: Implementar modal de membros do quadro
    }

    // Método para mostrar configurações do quadro
    showBoardSettings() {
        console.log('Board settings button clicked!');
        this.showNotification('Funcionalidade de configurações em desenvolvimento', 'info');
        // TODO: Implementar modal de configurações do quadro
    }
}

// Evitar múltiplas inicializações
if (!window.app) {
    document.addEventListener('DOMContentLoaded', () => {
        console.log('DOM loaded, initializing NotionTrelloApp...');
        window.app = new NotionTrelloApp();
        console.log('NotionTrelloApp initialized');
    });
}

// Add notification styles
const notificationStyles = `
    .notification {
        position: fixed;
        top: 20px;
        right: 20px;
        background: white;
        border-radius: 8px;
        padding: 1rem 1.5rem;
        box-shadow: 0 4px 12px rgba(0,0,0,0.15);
        display: flex;
        align-items: center;
        gap: 0.75rem;
        transform: translateX(400px);
        opacity: 0;
        transition: all 0.3s ease;
        z-index: 1000;
    }
    
    .notification.show {
        transform: translateX(0);
        opacity: 1;
    }
    
    .notification-success { border-left: 4px solid #10b981; }
    .notification-error { border-left: 4px solid #ef4444; }
    .notification-info { border-left: 4px solid #3b82f6; }
    
    .notification i {
        font-size: 1.1rem;
    }
    
    .notification-success i { color: #10b981; }
    .notification-error i { color: #ef4444; }
    .notification-info i { color: #3b82f6; }
    
    .empty-state, .error-state {
        text-align: center;
        padding: 3rem;
        color: #6b7280;
    }
    
    .empty-state h3, .error-state {
        font-size: 1.25rem;
        margin-bottom: 0.5rem;
        color: #374151;
    }
    
    /* Modal Styles */
    .modal-overlay {
        position: fixed;
        top: 0;
        left: 0;
        width: 100%;
        height: 100%;
        background: rgba(0, 0, 0, 0.5);
        display: flex;
        justify-content: center;
        align-items: center;
        z-index: 1000;
    }
    
    .modal-content {
        background: white;
        border-radius: 8px;
        padding: 1.5rem;
        width: 90%;
        max-width: 500px;
        max-height: 80vh;
        overflow-y: auto;
    }
    
    .modal-header {
        display: flex;
        justify-content: space-between;
        align-items: center;
        margin-bottom: 1.5rem;
        padding-bottom: 1rem;
        border-bottom: 1px solid #e5e7eb;
    }
    
    .modal-close {
        background: none;
        border: none;
        font-size: 1.5rem;
        cursor: pointer;
        color: #6b7280;
    }
    
    .form-group {
        margin-bottom: 1rem;
    }
    
    .form-group label {
        display: block;
        margin-bottom: 0.5rem;
        font-weight: 500;
        color: #374151;
    }
    
    .form-group input,
    .form-group textarea {
        width: 100%;
        padding: 0.75rem;
        border: 1px solid #d1d5db;
        border-radius: 4px;
        font-size: 1rem;
    }
    
    .form-group textarea {
        min-height: 100px;
        resize: vertical;
    }
    
    .form-actions {
        display: flex;
        gap: 0.75rem;
        margin-top: 1.5rem;
        padding-top: 1rem;
        border-top: 1px solid #e5e7eb;
    }
    
    .btn-danger {
        background-color: #ef4444;
        color: white;
        border: none;
        padding: 0.5rem 1rem;
        border-radius: 4px;
        cursor: pointer;
    }
    
    .btn-outline {
        background-color: transparent;
        color: #374151;
        border: 1px solid #d1d5db;
        padding: 0.5rem 1rem;
        border-radius: 4px;
        cursor: pointer;
    }
`;

// Inject notification styles
const styleSheet = document.createElement('style');
styleSheet.textContent = notificationStyles;
document.head.appendChild(styleSheet);