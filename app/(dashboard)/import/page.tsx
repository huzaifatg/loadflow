import React from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/ui/PageHeader';
import { ContextualHelp } from '@/components/ui/ContextualHelp';
import { CsvImportClient } from '@/components/import/CsvImportClient';
import { getCurrentUser } from '@/lib/auth';
import { redirect } from 'next/navigation';

export default async function ImportPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');

  return (
    <>
      <PageHeader
        eyebrow="Bulk Ingestion"
        title="Import Deliveries"
        description="Upload a CSV spreadsheet to auto-map columns, validate rows in a preview, and import deliveries cleanly as a single all-or-nothing batch."
      >
        <ContextualHelp
          topic="csv-import"
          variant="link"
          label="How CSV import works"
          align="right"
          preserveFormContext
        />
      </PageHeader>
      <CsvImportClient />
      <div className="max-w-2xl mx-auto mt-6 text-center">
        <Link
          href="/import/history"
          className="text-sm text-gray-500 hover:text-blue-600 transition-colors"
        >
          View Import History →
        </Link>
      </div>
    </>
  );
}
