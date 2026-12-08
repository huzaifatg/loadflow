import React from 'react';
import { redirect } from 'next/navigation';
import { SlidersHorizontal } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { ButtonLink } from '@/components/ui/Button';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { RecommendationView } from '@/components/loads/RecommendationView';
import { getCurrentUser } from '@/lib/auth';

export default async function RecommendPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: 'Load Plans', href: '/loads' },
          { label: 'Recommendations' },
        ]}
        eyebrow="Intelligent Dispatch"
        title="Fleet & Driver Recommendation Engine"
        description="Scores eligible trucks and drivers across capacity fit, availability, and recent workload to build a single Draft load plan for your target date."
      >
        <ContextualHelp
          topic="recommendations"
          variant="link"
          label="How is this scored?"
          align="right"
        />
        <ButtonLink href="/loads/optimize" variant="secondary" size="sm">
          <SlidersHorizontal className="h-3.5 w-3.5 text-primary-600" />
          Multi-Truck Optimizer
        </ButtonLink>
      </PageHeader>
      <RecommendationView />
    </div>
  );
}
