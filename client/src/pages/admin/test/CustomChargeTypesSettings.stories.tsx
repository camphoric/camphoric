/**
 * Stories for the event's custom charge types in Settings (SPEC §8.8; §15,
 * DR-184, DR-185): an Admin's list (add, edit, delete), a Registrar's (no
 * delete), a Reporter's (view only), and an event with none. The story keeps
 * the types itself, so adding, editing and deleting work without a backend:
 * names are checked as the server does, and the delete preview refuses the
 * type campers still have (Linens). Run `npm run storybook`.
 */

import { ModalsProvider } from '@mantine/modals';
import type { Meta, StoryFn } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ApiCustomChargeType, ApiDeletePreview, Role } from 'api-types';
import { PermissionsProvider } from 'hooks/permissions';
import { useState } from 'react';

import { nameProblem } from '../CustomChargeTypeForm';
import { CustomChargeTypesSettings } from '../CustomChargeTypesSettings';
import { CHARGE_TYPES } from './customChargeTypeFixtures';

const realFetch = window.fetch.bind(window);
const YOU = { id: 1, username: 'admin', first_name: 'Alex', last_name: 'Admin' };
/** The type campers still have charges of. */
const IN_USE = 'linens';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const preview = (blockedBy: string | null): ApiDeletePreview => ({
  can_delete: !blockedBy,
  blocked_by: blockedBy ? [{ detail: blockedBy, count: 1, items: ['Linens $25.00'] }] : [],
  deletes: [],
  changes: [],
  restorable: false,
});

function stubApi(initial: ApiCustomChargeType[]) {
  let rows = [...initial];
  let nextId = 100;
  window.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? 'GET').toUpperCase();
    if (url.endsWith('/api/user')) return json(YOU);
    if (url.includes('/api/leases/')) {
      return method === 'GET' ? json([]) : new Response(null, { status: 204 });
    }
    if (!url.includes('/api/customchargetypes/')) return realFetch(input, init);

    const id = Number(new URL(url, window.location.href).pathname.split('/').filter(Boolean)[2]);
    const row = rows.find((r) => r.id === id);
    if (url.includes('/delete-preview/')) {
      return json(
        preview(row?.name === IN_USE ? 'Campers or registrations still have this charge.' : null),
      );
    }
    const body = init?.body
      ? (JSON.parse(init.body as string) as Partial<ApiCustomChargeType>)
      : {};
    const refuse = (name: string | undefined) => {
      if (name === undefined || name === row?.name) return null;
      const problem = nameProblem(name);
      if (problem) return json({ name: [`${problem}.`] }, 400);
      if (rows.some((r) => r.name === name && r.id !== row?.id)) {
        return json({ name: ['Another charge type of this event has this name.'] }, 400);
      }
      return null;
    };
    if (method === 'POST') {
      const refused = refuse(body.name);
      if (refused) return refused;
      const now = new Date().toISOString();
      const made: ApiCustomChargeType = {
        id: nextId++,
        event: 7,
        name: body.name ?? '',
        label: body.label ?? '',
        created_at: now,
        updated_at: now,
        version: 1,
      };
      rows = [...rows, made];
      return json(made, 201);
    }
    if (method === 'PATCH' && row) {
      const refused = refuse(body.name);
      if (refused) return refused;
      const changed = { ...row, ...body, version: row.version + 1 };
      rows = rows.map((r) => (r.id === id ? changed : r));
      return json(changed);
    }
    if (method === 'DELETE') {
      rows = rows.filter((r) => r.id !== id);
      return new Response(null, { status: 204 });
    }
    return json(rows);
  };
}

function Harness({ rows, userRole }: { rows: ApiCustomChargeType[]; userRole: Role }) {
  const [client] = useState(() => {
    stubApi(rows);
    return new QueryClient({ defaultOptions: { queries: { retry: false } } });
  });
  return (
    <QueryClientProvider client={client}>
      <PermissionsProvider userRole={userRole}>
        <ModalsProvider>
          <div style={{ maxWidth: 800, padding: 16 }}>
            <CustomChargeTypesSettings eventId="7" />
          </div>
        </ModalsProvider>
      </PermissionsProvider>
    </QueryClientProvider>
  );
}

export default { title: 'Custom Charge Types Settings' } satisfies Meta;

export const AsAdmin: StoryFn = () => <Harness rows={CHARGE_TYPES} userRole="admin" />;
export const AsRegistrar: StoryFn = () => <Harness rows={CHARGE_TYPES} userRole="registrar" />;
export const AsReporter: StoryFn = () => <Harness rows={CHARGE_TYPES} userRole="reporter" />;
export const NoTypes: StoryFn = () => <Harness rows={[]} userRole="admin" />;
