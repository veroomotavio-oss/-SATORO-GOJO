import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { WorkspaceProvider } from '../src/workspace';

export default function RootLayout() {
  return (
    <WorkspaceProvider>
      <StatusBar style="light" />
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#0B1118' } }} />
    </WorkspaceProvider>
  );
}
