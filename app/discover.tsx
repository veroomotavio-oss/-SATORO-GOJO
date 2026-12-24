import React, { useRef, useState } from 'react';
import { Text, View, ActivityIndicator, Linking } from 'react-native';
import { useWorkspace } from '../src/workspace';
import { discoverGojoOpportunities, GojoDiscovery } from '../src/gojo-api';
import { Action, Empty, Item, Page, Panel, palette } from '../src/ui';

export default function DiscoverScreen() {
  const { opportunities, addOpportunity, approveOpportunity } = useWorkspace();
  const [discovery, setDiscovery] = useState<GojoDiscovery | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const discoveryInFlight = useRef(false);
  const savingOpportunityKeys = useRef(new Set<string>());
  const titleKey = (value: string) => value.trim().toLocaleLowerCase();

  const runDiscovery = async () => {
    if (discoveryInFlight.current) return;
    discoveryInFlight.current = true;
    setLoading(true);
    setError('');
    try {
      const result = await discoverGojoOpportunities();
      setDiscovery(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'GOJO could not complete discovery.');
    } finally {
      discoveryInFlight.current = false;
      setLoading(false);
    }
  };

  const saveOpportunity = (x: NonNullable<GojoDiscovery>['opportunities'][number]) => {
    const key = titleKey(x.title);
    if (savingOpportunityKeys.current.has(key)) return;
    savingOpportunityKeys.current.add(key);
    const alreadySaved = opportunities.some(o => titleKey(o.title) === key);
    if (!alreadySaved) addOpportunity({ title: x.title, audience: x.audience, problem: x.problem, idea: x.idea, research: x.research });
    setDiscovery(current => current ? { ...current, opportunities: current.opportunities.filter(o => titleKey(o.title) !== key) } : null);
  };

  const researchCoverage = discovery?.researchStatus === 'sources_found'
    ? 'Public source leads attached.'
    : discovery?.researchStatus === 'partial'
      ? 'Some options have public source leads; others remain hypotheses.'
      : discovery?.researchStatus === 'not_configured'
        ? 'Live source search is not configured; all options remain hypotheses.'
        : discovery?.researchStatus === 'no_sources'
          ? 'No usable public sources were returned; options remain hypotheses.'
          : 'The research provider was unavailable; options remain hypotheses.';

  return (
    <Page kicker="OPPORTUNITY SCOUT" title="DISCOVERY" subtitle="GOJO prepares zero-capital-first options. When live search is configured, it attaches public source leads for your review; search results are not proof of demand.">
      <Panel title="AUTOMATIC OPPORTUNITY DISCOVERY">
        <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 18, marginBottom: 12 }}>
          GOJO prioritizes zero-capital ideas, low-cost validation and realistic first steps. It will not ask you to invent the business idea yourself.
        </Text>
        <Action label={loading ? 'GOJO IS PREPARING OPTIONS…' : 'DISCOVER 3 BUSINESS OPPORTUNITIES'} onPress={runDiscovery} />
        {loading ? (
          <View style={{ padding: 16, alignItems: 'center' }}>
            <ActivityIndicator color={palette.purple} />
            <Text style={{ color: palette.muted, fontSize: 10, marginTop: 8 }}>
              Preparing three candidate ideas. Public source search will be attached only if the research provider is configured…
            </Text>
          </View>
        ) : null}
        {error ? <Text style={{ color: '#B3261E', fontSize: 11, lineHeight: 17, marginTop: 10 }}>{error}</Text> : null}
      </Panel>

      {discovery ? (
        <Panel title="GOJO'S PROPOSED OPPORTUNITIES">
          <Text style={{ color: palette.muted, fontSize: 11, lineHeight: 18 }}>{discovery.summary}</Text>
          <Text style={{ color: palette.muted, fontSize: 10, lineHeight: 17, marginTop: 8 }}>
            Research coverage: {researchCoverage}
          </Text>
          {discovery.opportunities.filter(x => !opportunities.some(o => titleKey(o.title) === titleKey(x.title))).length === 0 ? (
            <Empty text="All three options have been saved or matched an opportunity already in your workspace." />
          ) : discovery.opportunities
            .filter(x => !opportunities.some(o => titleKey(o.title) === titleKey(x.title)))
            .map((x, i) => (
              <Item
                key={x.title}
                title={(i + 1) + '. ' + x.title}
                detail={
                  'Customer: ' + x.audience +
                  '\nProblem: ' + x.problem +
                  '\nOffer: ' + x.idea +
                  '\nStartup requirements: ' + x.startupCost +
                  '\nZero-capital route: ' + x.zeroCapitalPath +
                  '\nValidation: ' + x.validationSteps.join(' • ') +
                  '\nRisks: ' + x.risks.join(' • ') +
                  '\nNeeds verification: ' + x.evidenceNeeded.join(' • ') +
                  '\nResearch: ' + x.research.note +
                  '\nSearch date: ' + x.research.retrievedAt
                }
                tag={x.research.status === 'sources_found' ? 'SOURCES FOUND' : 'HYPOTHESIS'}
              >
                {x.research.sources.map((source, index) => (
                  <Text
                    key={source.url + index}
                    onPress={() => {
                      if (source.url.startsWith('https://')) {
                        void Linking.openURL(source.url).catch(() => setError('Could not open that source link.'));
                      }
                    }}
                    style={{ color: palette.purple, fontSize: 10, lineHeight: 16, marginTop: 7, textDecorationLine: 'underline' }}
                  >
                    {source.publisher} — {source.title}{source.pageAge ? ' · ' + source.pageAge : ''}{'\n'}{source.excerpt}
                  </Text>
                ))}
                <Action label="SAVE AS OPPORTUNITY" onPress={() => saveOpportunity(x)} />
              </Item>
            ))}
          <Text style={{ color: palette.muted, fontSize: 9, lineHeight: 15, marginTop: 10 }}>
            Source excerpts are search-provider summaries, not independent verification. Review original pages and check current customers, competitors, prices and local requirements before spending money. No option is approved automatically.
          </Text>
        </Panel>
      ) : null}

      <Panel title={`SAVED OPPORTUNITIES · ${opportunities.length}`}>
        {opportunities.length === 0 ? (
          <Empty text="No saved opportunities yet. Run automatic discovery above." />
        ) : opportunities.map(o => (
          <Item
            key={o.id}
            title={o.title}
            detail={`Audience: ${o.audience || 'Not specified'}\nProblem: ${o.problem || 'Not specified'}\nSolution: ${o.idea}\nResearch: ${o.research?.note || 'No source research was saved.'}\nSource leads: ${o.research?.sources.length || 0}\nResearch retrieved: ${o.research?.retrievedAt || 'Not available'}`}
            tag={o.status}
          >
            {o.research?.sources.map((source, index) => (
              <Text
                key={source.url + index}
                onPress={() => {
                  if (source.url.startsWith('https://')) {
                    void Linking.openURL(source.url).catch(() => setError('Could not open that source link.'));
                  }
                }}
                style={{ color: palette.purple, fontSize: 10, lineHeight: 16, marginTop: 7, textDecorationLine: 'underline' }}
              >
                {source.publisher} — {source.title}{source.pageAge ? ' · ' + source.pageAge : ''}
              </Text>
            ))}
            {o.status === 'New' ? (
              <Action label="APPROVE & CREATE PROJECT" onPress={() => approveOpportunity(o.id)} />
            ) : (
              <Text style={{ color: palette.green, fontSize: 9, fontWeight: '800', marginTop: 8 }}>PROJECT CREATED FROM THIS IDEA</Text>
            )}
          </Item>
        ))}
      </Panel>
    </Page>
  );
}
