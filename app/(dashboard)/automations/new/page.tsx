import React from 'react';
import { redirect } from 'next/navigation';
import { getAuthContext } from '@/lib/auth';
import { canManageAutomations, canViewAutomations } from '@/lib/security/roles';
import { AUTOMATION_TEMPLATES, getAutomationTemplate } from '@/lib/automations/templates';
import {
  WorkflowBuilderClient,
  type SerializedAutomationForBuilder,
} from '@/components/automations/WorkflowBuilderClient';
import type { WorkflowDefinitionV1 } from '@/lib/automations/types';

export const dynamic = 'force-dynamic';

export default async function NewAutomationPage({
  searchParams,
}: {
  searchParams: Promise<{ template?: string }>;
}) {
  const auth = await getAuthContext();
  if (!auth) redirect('/login');
  if (!canViewAutomations(auth.role)) redirect('/dashboard');

  const resolvedParams = await searchParams;
  const tpl = resolvedParams.template
    ? getAutomationTemplate(resolvedParams.template)
    : undefined;

  const fallbackDefinition: WorkflowDefinitionV1 = tpl
    ? (JSON.parse(JSON.stringify(tpl.definition)) as WorkflowDefinitionV1)
    : {
        schemaVersion: 1,
        trigger: { type: 'CSV_IMPORT_COMPLETED' },
        conditions: [],
        actions: [
          {
            id: 'act-initial-1',
            type: 'GENERATE_LOAD_PROPOSAL',
            label: 'Generate optimized load proposal',
            config: { targetDateMode: 'today' },
          },
        ],
      };

  const initialAutomation: SerializedAutomationForBuilder = {
    name: tpl ? tpl.name : AUTOMATION_TEMPLATES[0].name.replace('Automatic', 'Custom'),
    description: tpl?.description ?? null,
    status: 'DRAFT',
    templateKey: tpl?.key ?? null,
    definition: fallbackDefinition,
    executions: [],
  };

  return (
    <WorkflowBuilderClient
      mode={auth.isDemo ? 'demo' : 'create'}
      initialAutomation={initialAutomation}
      canManage={canManageAutomations(auth.role)}
      isDemo={auth.isDemo}
    />
  );
}
