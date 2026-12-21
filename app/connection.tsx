import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Action, Item, Page, Panel } from '../src/ui';

const KEY = 'satoro-gojo-ai-backend-url';
const C = { white: '#F7F3FF', muted: '#9A91AD', purple: '#D0B9FF', green: '#82D6A2', amber: '#F0C18D' };

export default function ConnectionScreen() {
  const [url, setUrl] = useState('');
  const [savedUrl, setSavedUrl] = useState('');
  const [status, setStatus] = useState<'loading' | 'not-connected' | 'checking' | 'connected' | 'error'>('loading');
  const [message, setMessage] = useState('Loading saved connection settings…');

  useEffect(() => {
    AsyncStorage.getItem(KEY).then(value => {
      const clean = value || '';
      setUrl(clean);
      setSavedUrl(clean);
      setStatus('not-connected');
      setMessage(clean ? 'Endpoint saved. Run the connection test to verify it.' : 'No backend endpoint has been configured yet.');
    }).catch(() => {
      setStatus('error');
      setMessage('Could not read local connection settings.');
    });
  }, []);

  const save = async () => {
    const clean = url.trim().replace(/\/$/, '');
    if (clean && !/^https:\/\//i.test(clean)) {
      setStatus('error');
      setMessage('Use a secure HTTPS address. Do not paste an API key here.');
      return;
    }
    try {
      if (clean) await AsyncStorage.setItem(KEY, clean);
      else await AsyncStorage.removeItem(KEY);
      setUrl(clean);
      setSavedUrl(clean);
      setStatus('not-connected');
      setMessage(clean ? 'Backend address saved on this device. It is not verified yet.' : 'Backend address cleared.');
    } catch {
      setStatus('error');
      setMessage('Could not save the backend address.');
    }
  };

  const test = async () => {
    const clean = (savedUrl || url).trim().replace(/\/$/, '');
    if (!clean || !/^https:\/\//i.test(clean)) {
      setStatus('error');
      setMessage('Enter and save your HTTPS backend address first.');
      return;
    }
    setStatus('checking');
    setMessage('Checking the backend health endpoint…');
    try {
      const response = await fetch(clean + '/health', { method: 'GET' });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      setStatus('connected');
      setMessage('Backend responded successfully. This confirms server reachability only; AI chat still needs to be implemented and tested.');
    } catch (error) {
      setStatus('error');
      setMessage('Connection test failed. Check the URL and make sure the backend exposes GET /health. ' + (error instanceof Error ? error.message : 'Network error'));
    }
  };

  const color = status === 'connected' ? C.green : status === 'error' ? '#F0A08E' : status === 'checking' || status === 'loading' ? C.purple : C.amber;

  return (
    <Page kicker="SETTINGS · SECURE AI GATEWAY" title="AI CONNECTION" subtitle="Connect SATORO GOJO to a backend that can securely call an AI provider. This screen never asks for or stores an AI secret key.">
      <Panel title="CONNECTION STATUS">
        <View style={{ borderWidth: 1, borderColor: color + '66', backgroundColor: '#0D0917', borderRadius: 11, padding: 13 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {status === 'checking' || status === 'loading' ? <ActivityIndicator size="small" color={color} /> : <View style={{ width: 7, height: 7, borderRadius: 5, backgroundColor: color }} />}
            <Text style={{ color, fontSize: 10, fontWeight: '900', letterSpacing: 1 }}>{status === 'connected' ? 'BACKEND REACHABLE' : status === 'checking' ? 'TESTING CONNECTION' : status === 'loading' ? 'LOADING' : status === 'error' ? 'CONNECTION ISSUE' : 'NOT CONNECTED'}</Text>
          </View>
          <Text style={{ color: C.muted, fontSize: 11, lineHeight: 18, marginTop: 9 }}>{message}</Text>
        </View>
      </Panel>

      <Panel title="BACKEND ADDRESS">
        <Text style={{ color: C.muted, fontSize: 11, lineHeight: 18, marginBottom: 12 }}>Enter the HTTPS URL of your SATORO GOJO server. The server—not the Android app—will hold any provider API key. No backend has been deployed for this project yet.</Text>
        <Text style={{ color: C.purple, fontSize: 9, fontWeight: '800', letterSpacing: 1, marginBottom: 7 }}>SERVER URL</Text>
        <TextInput value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="https://your-server.example.com" placeholderTextColor="#70667F" style={{ minHeight: 46, borderRadius: 9, borderWidth: 1, borderColor: '#302441', backgroundColor: '#0C0915', paddingHorizontal: 12, color: C.white, fontSize: 12, marginBottom: 10 }} />
        <Action label="SAVE BACKEND ADDRESS" onPress={save} />
        <View style={{ height: 8 }} />
        <Action label="TEST CONNECTION" onPress={test} secondary />
      </Panel>

      <Panel title="AI PROVIDER">
        <Item title="Provider-neutral gateway" detail="The backend will let us choose an AI provider later without rebuilding the whole app. Free options will be evaluated first; paid usage stays disabled until you approve it." tag="PLANNED" />
        <Item title="Chat and agent execution" detail="A successful health check does not mean the AI agent is ready. We still need authenticated chat, task planning, tool permissions and server-side execution." tag="NOT BUILT" />
      </Panel>

      <Panel title="SECURITY RULES">
        <Item title="Never paste an API key into this screen" detail="Mobile app settings are not a safe place for provider secrets. Keys belong in server-side environment secrets." />
        <Item title="Use HTTPS and authentication" detail="The production gateway must verify the user, protect requests and apply rate limits before it can access AI services." />
        <Item title="You stay in control" detail="Sending messages, spending money and changing external accounts will require explicit permission or approval." />
      </Panel>
    </Page>
  );
}
