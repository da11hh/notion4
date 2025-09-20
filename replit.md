# Notion-Trello Hybrid - Complete Productivity Platform

## Overview
A comprehensive hybrid application combining the best features of Notion and Trello. This project provides a complete productivity platform with Kanban boards, document pages, databases, and real-time collaboration features. The application was successfully imported from GitHub and configured for the Replit environment.

## Recent Changes (September 19, 2025)
- Successfully imported from GitHub repository
- Configured Node.js/Express backend for Replit environment
- Set up SQLite database with complete schema and seed data
- Configured frontend for Replit proxy compatibility
- Set up workflow to run on port 5000
- **CRITICAL BUG FIXES**: Resolved multiple UI interaction issues
  - Fixed modal overlay blocking user interactions with pointer-events CSS fix
  - Added missing event listeners for "Membros" and "Configurações" buttons
  - Fixed timing problem where event listeners were bound before DOM elements existed
  - Separated auth and main app event listeners for better maintainability  
  - Added idempotency protection to prevent duplicate event listener bindings
  - **AUTO-UPDATE FIX**: Eliminated need for page refresh after creating boards/pages/databases
    - Boards now auto-open after creation and UI updates automatically
    - Pages and databases automatically switch to their respective sections
    - Real-time UI updates without manual refresh required
  - Prevented multiple application initializations causing conflicts
- All dashboard functionality now working correctly without page refresh requirements
- Board member and settings buttons now functional (showing development notifications)
- **LOGIN REMOVAL**: Completely removed login system - application now loads directly to dashboard
  - Removed all login/register forms and authentication screens from HTML
  - Modified JavaScript to skip authentication and go straight to main app
  - Changed background from gradient to clean light gray for better dashboard visibility
  - Using mock data instead of API calls to avoid authentication requirements
  - Application loads immediately to fully functional dashboard

## Project Architecture

### Backend (server.js)
- **Framework**: Express.js with Node.js
- **Database**: SQLite with complete relational schema
- **Security**: Helmet for security headers, CORS enabled for cross-origin requests
- **Real-time**: Socket.IO for live collaboration features
- **Authentication**: JWT-based user authentication with bcrypt password hashing
- **File Uploads**: Multer middleware for handling file attachments
- **API Endpoints**:
  - `/api/auth/*` - User authentication (login, register, logout)
  - `/api/workspaces/*` - Workspace management
  - `/api/boards/*` - Kanban board operations
  - `/api/cards/*` - Card management with lists and labels
  - `/api/pages/*` - Document page creation and editing
  - `/api/databases/*` - Database table management
  - `/api/uploads/*` - File upload handling

### Frontend (public/)
- **Structure**: Single-page application with tabbed navigation
- **Technology**: Vanilla HTML, CSS, and JavaScript with Socket.IO client
- **Features**:
  - **Trello Mode**: Complete Kanban board interface with drag-and-drop
  - **Notion Mode**: Document editor with block-based content
  - **Database Mode**: Spreadsheet-like data management
  - **Real-time Collaboration**: Live updates across all features
  - **User Authentication**: Login/register system
  - **Workspace Management**: Multi-workspace support
  - **Responsive Design**: Mobile-friendly interface

### Database Schema (SQLite)
- **Users**: User accounts with authentication
- **Workspaces**: Multi-tenant workspace system
- **Boards**: Kanban boards with customizable lists
- **Cards**: Tasks with descriptions, labels, and attachments
- **Pages**: Document pages with block-based content
- **Databases**: Custom data tables with typed columns
- **Members**: Workspace and board membership management
- **Labels**: Color-coded organization system

### Configuration
- **Port**: 5000 (required for Replit frontend)
- **Host**: 0.0.0.0 (required for Replit proxy compatibility)
- **Database**: SQLite with automatic schema initialization
- **Environment**: Configured with dotenv for environment variables
- **Workflow**: Runs `npm start` to start the Express server

## Key Features

### Trello-Style Boards
1. **Board Management**: Create and organize multiple Kanban boards
2. **Lists & Cards**: Drag-and-drop task management
3. **Labels & Colors**: Visual organization system
4. **Real-time Updates**: Live collaboration on boards

### Notion-Style Pages
1. **Document Creation**: Rich text document editing
2. **Block-based Content**: Flexible content structure
3. **Page Hierarchy**: Organized page tree navigation
4. **Collaborative Editing**: Real-time document collaboration

### Database Management
1. **Custom Tables**: Create structured data collections
2. **Typed Columns**: Support for various data types
3. **Filtering & Sorting**: Advanced data manipulation
4. **Integration**: Connect with boards and pages

### User & Workspace Management
1. **Authentication**: Secure login and registration
2. **Multi-workspace**: Separate contexts for different projects
3. **Member Management**: Team collaboration features
4. **Permissions**: Role-based access control

## Development
- The application runs on port 5000 as required by Replit
- CORS and host verification are properly configured for the Replit proxy environment
- Cache control is disabled to ensure updates are visible immediately
- SQLite database automatically initializes with schema and seed data
- Real-time features enabled through Socket.IO

## Default Credentials
- **Email**: admin@notion-trello.com
- **Password**: password

## Deployment
- Ready for autoscale deployment (suitable for stateless web applications)
- Uses production-ready Express server with security middleware
- SQLite database file persists between deployments
- No build step required (vanilla JavaScript/CSS/HTML)

## File Structure
```
├── server.js                 # Main Express server with Socket.IO
├── package.json              # Node.js dependencies and scripts
├── notion_trello.db          # SQLite database file
├── src/
│   ├── controllers/          # API endpoint controllers
│   ├── database/
│   │   ├── init.js          # Database initialization and seeding
│   │   └── schema.sql       # Complete database schema
│   ├── middleware/          # Authentication and validation middleware
│   ├── models/              # Database models and business logic
│   └── routes/              # Express route definitions
├── public/
│   ├── index.html           # Main application HTML
│   ├── styles.css           # Complete application styling
│   └── app.js              # Frontend JavaScript application
└── replit.md               # Project documentation
```

## Technologies Used
- **Backend**: Node.js, Express.js, SQLite, Socket.IO
- **Frontend**: HTML5, CSS3, JavaScript (ES6+)
- **Authentication**: JWT, bcryptjs
- **Security**: Helmet, CORS
- **File Handling**: Multer
- **Development**: Nodemon, Jest, Supertest
- **Real-time**: WebSocket connections via Socket.IO