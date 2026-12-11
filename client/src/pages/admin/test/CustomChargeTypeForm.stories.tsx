/**
 * Stories for the custom charge type form (SPEC §8.8; §15, DR-184): adding a
 * type (its name follows the label until edited), editing one, the type
 * cancellation fees are recorded as (its name can't change), and one with a
 * name saved before the naming rule. Submitting shows what would be saved;
 * nobody else is editing (the story answers the edit-lease calls itself). Run
 * `npm run storybook`.
 */

import { Stack } from '@mantine/core';
import type { Meta, StoryFn } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ApiCustomChargeType } from 'api-types';
import { useState } from 'react';

import { type CustomChargeTypeBody, CustomChargeTypeForm } from '../CustomChargeTypeForm';
import { sampleChargeType } from './customChargeTypeFixtures';

const realFetch = window.fetch.bind(window);
const YOU = { id: 1, username: 'admin', first_name: 'Alex', last_name: 'Admin' };

/**
 * Nobody else is editing it: looking up its lease finds none, and taking one
 * (once the form has changes) gives this tab its own, which it gives up again.
 */
function stubLeases() {
  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? 'GET';
    if (url.endsWith('/api/user')) return Promise.resolve(Response.json(YOU));
    if (url.includes('/api/leases/')) {
      if (method === 'DELETE') return Promise.resolve(new Response(null, { status: 204 }));
      if (method === 'POST') {
        const body = JSON.parse(init?.body as string) as Record<string, unknown>;
        const now = new Date();
        return Promise.resolve(
          Response.json({
            id: 1,
            model: body.model,
            object_id: body.object_id,
            event: 7,
            holder: { id: YOU.id, name: 'Alex Admin' },
            client_id: body.client_id,
            acquired_at: now.toISOString(),
            expires_at: new Date(now.getTime() + 90_000).toISOString(),
          }),
        );
      }
      return Promise.resolve(Response.json([]));
    }
    return realFetch(input, init);
  };
}

function Harness({ chargeType }: { chargeType?: ApiCustomChargeType }) {
  const [saved, setSaved] = useState<CustomChargeTypeBody>();
  const [client] = useState(() => {
    stubLeases();
    return new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  return (
    <QueryClientProvider client={client}>
      <Stack maw={520}>
        <CustomChargeTypeForm
          chargeType={chargeType}
          onSubmit={setSaved}
          onCancel={() => setSaved(undefined)}
        />
        {saved && <pre>{JSON.stringify(saved, null, 2)}</pre>}
      </Stack>
    </QueryClientProvider>
  );
}

export default { title: 'Custom Charge Type Form' } satisfies Meta;

export const New: StoryFn = () => <Harness />;

export const Editing: StoryFn = () => <Harness chargeType={sampleChargeType()} />;

export const CancellationFee: StoryFn = () => (
  <Harness
    chargeType={sampleChargeType({ id: 22, name: 'cancellation_fee', label: 'Cancellation fee' })}
  />
);

export const OldName: StoryFn = () => (
  <Harness chargeType={sampleChargeType({ id: 24, name: 'Badge Refund', label: 'Badge refund' })} />
);
