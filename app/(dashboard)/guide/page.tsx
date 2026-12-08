import React from 'react';
import { PageHeader } from '@/components/ui/PageHeader';
import { GuideExplorer } from '@/components/guide/GuideExplorer';

export default function GuidePage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        eyebrow="Product Documentation"
        title="LoadFlow Operations Guide"
        description="Step-by-step workflows, side-by-side feature comparisons, action consequences, and plain-language definitions for your fleet operations."
        actionLabel="Open Dispatch Board"
        actionHref="/dispatch"
      />
      <GuideExplorer />
    </div>
  );
}
