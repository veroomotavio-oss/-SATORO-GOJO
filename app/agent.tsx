import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { useWorkspace } from '../src/workspace';
import { Action, Empty, Field, Item, Page, Panel } from '../src/ui';

export default function AgentScreen() {
  const { projects, tasks, addTask } = useWorkspace();
  const [request, setRequest] = useState('');
  const [priority, setPriority] = useState<'Low' | 'Medium' | 'High'>('Medium');
  const [selectedProject, setSelectedProject] = useState('');
  const projectId = selectedProject || projects[0]?.id || '';

  const queueTask = () => {
    if (!request.trim() || !projectId) return;
    addTask(request.trim(), projectId, priority);
    setRequest('');
  };

  return (
    <Page kicker="GOJO AGENT · FOUNDATION MODE" title="AI AGENT" subtitle="Your command centre for business work. This first version organizes approved tasks; it does not yet connect to a live AI model or execute external actions.">
      <Panel title="AGENT CONNECTION">
        <View style={{ borderWidth: 1, borderColor: '#6B4B36', backgroundColor: '#21170F', borderRadius: 10, padding: 12 }}>
          <Text style={{ color: '#F0C18D', fontSize: 10, fontWeight: '900', letterSpacing: 1 }}>AI PROVIDER: NOT CONNECTED</Text>
          <Text style={{ color: '#B9A58E', fontSize: 11, lineHeight: 18, marginTop: 7 }}>Free-first mode is active. No paid API is configured and no API key is stored in this app. We will connect an AI provider after choosing a suitable option and confirming its cost.</Text>
        </View>
      </Panel>

      <Panel title="TASK INTAKE">
        <Field label="WHAT SHOULD GOJO HELP ORGANIZE?" value={request} onChangeText={setRequest} placeholder="Example: Prepare a launch checklist for my social media service" multiline />
        {projects.length === 0 ? <Empty text="Create a project in Build first. Then you can add work to its task queue here." /> : <>
          <Text style={{ color: '#A99ABF', fontSize: 9, marginBottom: 8 }}>SAVE UNDER PROJECT: {projects.find(p => p.id === projectId)?.name || 'Choose a project'}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginBottom: 12 }}>
            {projects.map(p => <Text key={p.id} onPress={() => setSelectedProject(p.id)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, overflow: 'hidden', backgroundColor: projectId === p.id ? '#493065' : '#211632', color: '#F7F3FF', fontSize: 9 }}>{projectId === p.id ? '✓ ' : ''}{p.name}</Text>)}
          </View>
          <Text style={{ color: '#A99ABF', fontSize: 9, marginBottom: 8 }}>PRIORITY: {priority.toUpperCase()}</Text>
          <View style={{ flexDirection: 'row', gap: 7, marginBottom: 12 }}>
            {(['Low', 'Medium', 'High'] as const).map(v => <Text key={v} onPress={() => setPriority(v)} style={{ paddingHorizontal: 10, paddingVertical: 8, borderRadius: 8, overflow: 'hidden', backgroundColor: priority === v ? '#493065' : '#211632', color: '#F7F3FF', fontSize: 9 }}>{priority === v ? '✓ ' : ''}{v}</Text>)}
          </View>
          <Action label="ADD TO TASK QUEUE" onPress={queueTask} />
        </>}
      </Panel>

      <Panel title={`CURRENT WORK QUEUE · ${tasks.filter(t => !t.done).length}`}>
        {tasks.filter(t => !t.done).length === 0 ? <Empty text="No queued tasks yet. Add a task above or create one in Build." /> : tasks.filter(t => !t.done).slice(0, 8).map(t => <Item key={t.id} title={t.title} detail={`Project: ${projects.find(p => p.id === t.projectId)?.name || 'Unknown'}`} tag={t.priority} />)}
      </Panel>

      <Panel title="NEXT CAPABILITIES">
        <Item title="AI planning and conversation" detail="Connect a model through a secure server-side endpoint. The app must never contain provider secret keys." tag="PLANNED" />
        <Item title="Business tools" detail="Customer records, offers, invoices and business reporting." tag="PLANNED" />
        <Item title="Connected services" detail="Email, messaging and payment integrations using official APIs and user-granted permissions." tag="PLANNED" />
        <Item title="Approval-controlled automation" detail="The agent can prepare actions; sensitive actions such as sending messages or spending money require your approval." tag="PLANNED" />
      </Panel>
    </Page>
  );
}
