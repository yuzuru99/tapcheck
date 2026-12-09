import './polyfill'
// Load the radar scheduler (in-app sweep + AppState listener) before the router
// boots, so arming a rule never races the navigator (see services/radar-task.ts).
import './services/radar-task'
import 'expo-router/entry'
