import React from 'react';
import { redirect } from 'next/navigation';
import { Sparkles } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ButtonLink } from '@/components/ui/Button';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { OptimizeLoadView } from '@/components/loads/OptimizeLoadView';
import { getCurrentUser } from '@/lib/auth';

export default async function OptimizeLoadPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Load Plans', href: '/loads' },
          { label: 'Load Optimizer' },
        ]}
        eyebrow="Multi-Vehicle Packing"
        title="Multi-Truck Load Optimizer"
        description="Automatically groups eligible pending deliveries into multiple vehicle loads based on payload weight capacity. It does not calculate driving routes or assign drivers."
      >
        <ContextualHelp
          topic="load-optimizer"
          variant="link"
          label="How does this work?"
          align="right"
        />
        <ButtonLink href="/loads/recommend" variant="secondary" size="sm">
          <Sparkles className="h-3.5 w-3.5 text-primary-600" />
          Single-Truck Recommender
        </ButtonLink>
      </PageHeader>
      <OptimizeLoadView />
    </div>
  );
}
