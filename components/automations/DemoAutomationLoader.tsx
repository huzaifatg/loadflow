'use client';

import React, { useMemo, useSyncExternalStore } from 'react';
import {
  WorkflowBuilderClient,
  type SerializedAutomationForBuilder,
} from './WorkflowBuilderClient';
import { getDemoAutomationById } from './demo-local';

const noopSubscribe = () => () => {};

export function DemoAutomationLoader({
  automationId,
  fallback,
}: {
  automationId: string;
  fallback: SerializedAutomationForBuilder;
}) {
  const isHydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const loaded = useMemo<SerializedAutomationForBuilder | null>(() => {
    if (!isHydrated) return null;
    const match = getDemoAutomationById(automationId);
    if (match) {
      return {
        id: match.id,
        name: match.name,
        description: match.description,
        status: match.status,
        templateKey: match.templateKey,
        definition: match.definition,
        executions: [],
      };
    }
    return { ...fallback, id: automationId };
  }, [isHydrated, automationId, fallback]);

  if (!loaded) {
    return (
      <div className="rounded-xl border border-gray-200 bg-white p-8 text-center text-xs text-gray-500">
        Loading demo workflow...
      </div>
    );
  }

  return (
    <WorkflowBuilderClient
      key={`${loaded.id}-${loaded.name}`}
      mode="demo"
      initialAutomation={loaded}
      canManage={false}
      isDemo
    />
  );
}
