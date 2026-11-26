import { ImageResponse } from 'next/og';

export const alt = 'LoadFlow — Dispatch and load planning, simplified.';
export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '72px 84px',
          backgroundColor: '#f8fafc',
          color: '#0f172a',
          borderBottom: '12px solid #4f46e5',
          fontFamily: 'sans-serif',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: '12px',
              backgroundColor: '#4f46e5',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '24px',
              fontWeight: 700,
            }}
          >
            LF
          </div>
          <span style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.02em' }}>
            LoadFlow
          </span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '920px' }}>
          <div style={{ fontSize: '60px', fontWeight: 700, lineHeight: 1.1, letterSpacing: '-0.03em' }}>
            Dispatch and load planning, simplified.
          </div>
          <div style={{ fontSize: '26px', color: '#475569', lineHeight: 1.4 }}>
            Plan loads, organize deliveries, coordinate dispatch and keep customers informed from one workspace.
          </div>
        </div>

        <div style={{ fontSize: '20px', color: '#64748b' }}>
          Private Preview · Invite-Only B2B Logistics Software
        </div>
      </div>
    ),
    { ...size }
  );
}
