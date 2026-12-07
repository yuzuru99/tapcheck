import './polyfill'
// Register the radar background task before the router boots so the headless
// context can find the task definition (see services/radar-task.ts).
import './services/radar-task'
import 'expo-router/entry'
