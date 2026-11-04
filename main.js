/**
 * Main Application Entrypoint
 */
import * as Globals from './modules/globals.js';
import * as AppModules from './modules/index.js';

// Bind everything to window so inline HTML attributes work without refactoring markup
Object.assign(window, Globals, AppModules);

// Run top-level DOM listeners and initialization logic
import './modules/init.js';

console.log("Application initialized successfully.");