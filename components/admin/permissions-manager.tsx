"use client";

import { useActionState, useState } from "react";
import {
  addPermissionAction,
  addRoleAction,
  deletePermissionAction,
  deleteRoleAction,
  saveRoleMatrixAction,
  type PermissionActionState,
} from "@/app/admin/permissions/actions";
import { saveUserAccessAction, type UserActionState } from "@/app/admin/users/actions";
import { BUILTIN_PERMISSIONS, type Capability, type PermissionsConfig, type Role } from "@/types/permissions";
import type { PublicUser } from "@/lib/auth/users";
import type { EffectiveAccess } from "@/lib/auth/effective";
import { Button } from "@/components/ui/button";
import {
  Badge,
  EmptyRow,
  ICON_BTN_DANGER,
  INPUT,
  Notice,
  Panel,
  ROW,
  TD,
  TH,
  Table,
  TrashIcon,
} from "@/components/admin/admin-ui";
import {
  CAPABILITY_COLUMNS,
  CELL,
  CHECKBOX,
  MatrixHeader,
  MatrixLegend,
  Mark,
  NotApplicable,
  STICKY_TD,
  SubHeading,
  TagHeader,
  groupEdge,
} from "@/components/admin/matrix";

const INITIAL: PermissionActionState = {};
const INITIAL_USER: UserActionState = {};

export interface PermissionAbilities {
  username: string;
  isAdmin: boolean;
  /** Capabilities the viewer holds; partial admins can only grant these. */
  held: Capability[];
  rolesWrite: boolean;
  rolesUpdate: boolean;
  rolesDelete: boolean;
  usersRead: boolean;
  usersUpdate: boolean;
}

export interface PermissionUsage {
  roles: number;
  users: number;
  pages: number;
}

// ── Role matrix ───────────────────────────────────────────────────────────────

function RoleMatrix({ config, abilities }: { config: PermissionsConfig; abilities: PermissionAbilities }) {
  const [state, action, pending] = useActionState(saveRoleMatrixAction, INITIAL);
  const [deleteState, deleteAction, deletePending] = useActionState(deleteRoleAction, INITIAL);
  const [addState, addAction, addPending] = useActionState(addRoleAction, INITIAL);
  const [dirty, setDirty] = useState(false);
  const held = new Set(abilities.held);
  const { roles, permissions } = config;

  // Partial admins can only tick or untick capabilities they hold themselves.
  const capEditable = (cap: Capability) => abilities.rolesUpdate && (abilities.isAdmin || held.has(cap));

  return (
    <Panel
      heading="Roles"
      subheading="A role is a bundle: which tagged pages its holders can see, and which admin areas they can change. Most roles only need the first part."
      actions={
        abilities.rolesUpdate && roles.length > 0 ? (
          <>
            {dirty && <span className="text-xs text-warning">Unsaved changes</span>}
            <Button type="submit" form="role-matrix" disabled={pending || !dirty} size="sm">
              {pending ? "Saving…" : "Save roles"}
            </Button>
          </>
        ) : undefined
      }
    >
      {(state.error || state.success || deleteState.error || deleteState.success) && (
        <div className="px-6 pt-4">
          <Notice error={state.error ?? deleteState.error} success={state.success ?? deleteState.success} />
        </div>
      )}

      {/* Delete buttons in the table submit this form, so the forms aren't nested. */}
      <form id="delete-role" action={deleteAction} />

      <form
        id="role-matrix"
        key={JSON.stringify(roles)}
        action={async (fd) => {
          await action(fd);
          setDirty(false);
        }}
        onChange={() => setDirty(true)}
      >
        {roles.map((r) => <input key={r.id} type="hidden" name="roles" value={r.id} />)}
        {roles.length === 0 ? (
          <p className="px-6 py-6 text-sm text-fg-subtle">No roles yet. Add one below.</p>
        ) : (
          <>
            <SubHeading title="Can see" hint="Pages and widgets carrying these tags." />
            <Table>
              <TagHeader rowLabel="Role" tags={permissions} />
              <tbody>
                {roles.map((role) => (
                  <RoleTagRow
                    key={role.id}
                    role={role}
                    tags={permissions.map((p) => p.id)}
                    editable={abilities.rolesUpdate}
                    canDelete={abilities.rolesDelete && (abilities.isAdmin || (role.capabilities ?? []).every((c) => held.has(c)))}
                    deletePending={deletePending}
                  />
                ))}
              </tbody>
            </Table>

            <SubHeading title="Can change" hint="Admin screens holders can use. Leave a row empty for a view-only role." />
            <Table>
              <MatrixHeader rowLabel="Role" />
              <tbody>
                {roles.map((role) => (
                  <RoleCapabilityRow key={role.id} role={role} capEditable={capEditable} />
                ))}
              </tbody>
            </Table>
            <MatrixLegend />
          </>
        )}
      </form>

      {abilities.rolesWrite && (
        <form action={addAction} className="px-6 py-4 border-t border-line flex flex-col gap-3">
          <Notice error={addState.error} success={addState.success} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 w-56">
              <span className="text-xs font-medium text-fg-muted">New role</span>
              <input name="label" type="text" placeholder="Media manager" className={INPUT} />
            </label>
            <label className="flex flex-col gap-1.5 w-44">
              <span className="text-xs font-medium text-fg-muted">ID (optional)</span>
              <input name="id" type="text" placeholder="media-manager" className={INPUT} />
            </label>
            <Button type="submit" variant="secondary" disabled={addPending}>
              {addPending ? "Adding…" : "Add role"}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

function RoleName({ role, canDelete, deletePending }: { role: Role; canDelete: boolean; deletePending: boolean }) {
  return (
    <div className="flex items-center gap-2">
      <div className="min-w-0">
        <p className="text-sm font-medium text-fg">{role.label}</p>
        <p className="text-xs font-mono text-fg-subtle">{role.id}</p>
      </div>
      {canDelete && (
        <button
          type="submit"
          form="delete-role"
          name="id"
          value={role.id}
          disabled={deletePending}
          className={`${ICON_BTN_DANGER} ml-auto`}
          aria-label={`Delete role ${role.label}`}
          onClick={(e) => {
            if (!confirm(`Delete role "${role.label}"? Users lose what it grants.`)) e.preventDefault();
          }}
        >
          <TrashIcon />
        </button>
      )}
    </div>
  );
}

function RoleTagRow({
  role,
  tags,
  editable,
  canDelete,
  deletePending,
}: {
  role: Role;
  tags: string[];
  editable: boolean;
  canDelete: boolean;
  deletePending: boolean;
}) {
  return (
    <tr className={ROW}>
      <td className={STICKY_TD}>
        <RoleName role={role} canDelete={canDelete} deletePending={deletePending} />
      </td>
      {tags.length === 0 && <td className={`${CELL} border-l border-line`} />}
      {tags.map((t) => (
        <td key={t} className={`${CELL} border-l border-line`}>
          <input
            type="checkbox"
            name="grant"
            value={`${role.id}|perm|${t}`}
            defaultChecked={role.permissions.includes(t)}
            disabled={!editable}
            aria-label={`${role.label} can see ${t}`}
            className={CHECKBOX}
          />
        </td>
      ))}
    </tr>
  );
}

function RoleCapabilityRow({ role, capEditable }: { role: Role; capEditable: (cap: Capability) => boolean }) {
  const caps = new Set(role.capabilities ?? []);
  return (
    <tr className={ROW}>
      <td className={STICKY_TD}>
        <p className="text-sm font-medium text-fg">{role.label}</p>
        {caps.size === 0 && <p className="text-xs text-fg-subtle">View only</p>}
      </td>
      {CAPABILITY_COLUMNS.map(({ cap, help }, i) =>
        help ? (
          <td key={cap} className={`${CELL} ${groupEdge(i)}`}>
            <input
              type="checkbox"
              name="grant"
              value={`${role.id}|cap|${cap}`}
              defaultChecked={caps.has(cap)}
              disabled={!capEditable(cap)}
              aria-label={`${role.label}: ${cap}`}
              className={CHECKBOX}
            />
            {/* Disabled boxes aren't submitted; keep what they hold. */}
            {!capEditable(cap) && caps.has(cap) && <input type="hidden" name="grant" value={`${role.id}|cap|${cap}`} />}
          </td>
        ) : (
          <NotApplicable key={cap} edge={groupEdge(i)} />
        )
      )}
    </tr>
  );
}

// ── Permissions list ──────────────────────────────────────────────────────────

function PermissionsTable({
  config,
  usage,
  abilities,
}: {
  config: PermissionsConfig;
  usage: Record<string, PermissionUsage>;
  abilities: PermissionAbilities;
}) {
  const [state, action, pending] = useActionState(addPermissionAction, INITIAL);
  const [deleteState, deleteAction, deletePending] = useActionState(deletePermissionAction, INITIAL);

  return (
    <Panel
      heading="View tags"
      subheading="Labels that hide pages and widgets. Put a tag on a page or widget and only people holding it (through a role or directly) can see it."
    >
      {(deleteState.error || deleteState.success) && (
        <div className="px-6 pt-4"><Notice error={deleteState.error} success={deleteState.success} /></div>
      )}
      <Table>
        <thead>
          <tr>
            <th className={TH}>Tag</th>
            <th className={TH}>ID</th>
            <th className={`${TH} text-right`} title="Roles that include this tag">In roles</th>
            <th className={`${TH} text-right`} title="Users given this tag directly">Given directly</th>
            <th className={`${TH} text-right`} title="Pages that require this tag">On pages</th>
            <th className={TH}><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {config.permissions.length === 0 ? (
            <EmptyRow colSpan={6}>No view tags yet.</EmptyRow>
          ) : (
            config.permissions.map((p) => {
              const u = usage[p.id] ?? { roles: 0, users: 0, pages: 0 };
              return (
                <tr key={p.id} className={ROW}>
                  <td className={`${TD} font-medium text-fg`}>
                    {p.label}
                    {BUILTIN_PERMISSIONS.some((b) => b.id === p.id) && (
                      <span className="ml-2"><Badge label="Built in" title="Can't be deleted" /></span>
                    )}
                  </td>
                  <td className={`${TD} font-mono text-xs text-fg-subtle`}>{p.id}</td>
                  <td className={`${TD} text-right tabular-nums text-fg-muted`}>{u.roles}</td>
                  <td className={`${TD} text-right tabular-nums text-fg-muted`}>{u.users}</td>
                  <td className={`${TD} text-right tabular-nums text-fg-muted`}>{u.pages}</td>
                  <td className={`${TD} text-right w-12`}>
                    {abilities.rolesDelete && !BUILTIN_PERMISSIONS.some((b) => b.id === p.id) && (
                      <form
                        action={deleteAction}
                        onSubmit={(e) => {
                          if (!confirm(`Delete "${p.label}"? It's removed from every role and user.`)) e.preventDefault();
                        }}
                      >
                        <input type="hidden" name="id" value={p.id} />
                        <button type="submit" disabled={deletePending} className={ICON_BTN_DANGER} aria-label={`Delete ${p.label}`}>
                          <TrashIcon />
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </Table>
      {abilities.rolesWrite && (
        <form action={action} className="px-6 py-4 border-t border-line flex flex-col gap-3">
          <Notice error={state.error} success={state.success} />
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1.5 w-56">
              <span className="text-xs font-medium text-fg-muted">New view tag</span>
              <input name="label" type="text" placeholder="Media access" className={INPUT} />
            </label>
            <label className="flex flex-col gap-1.5 w-44">
              <span className="text-xs font-medium text-fg-muted">ID (optional)</span>
              <input name="id" type="text" placeholder="media" className={INPUT} />
            </label>
            <Button type="submit" variant="secondary" disabled={pending}>
              {pending ? "Adding…" : "Add tag"}
            </Button>
          </div>
        </form>
      )}
    </Panel>
  );
}

// ── User access ───────────────────────────────────────────────────────────────

function UserAccessMatrix({
  config,
  users,
  abilities,
}: {
  config: PermissionsConfig;
  users: PublicUser[];
  abilities: PermissionAbilities;
}) {
  const [state, action, pending] = useActionState(saveUserAccessAction, INITIAL_USER);
  const [dirty, setDirty] = useState(false);
  const held = new Set(abilities.held);
  const people = users.filter((u) => u.role !== "admin");
  // Matches the server: partial admins can't change their own access.
  const editable = (u: PublicUser) => abilities.usersUpdate && (abilities.isAdmin || u.username !== abilities.username);
  // A role you can newly grant: you hold everything it includes.
  const grantable = (r: Role) => abilities.isAdmin || (r.capabilities ?? []).every((c) => held.has(c));

  const cols = config.roles.length + config.permissions.length;

  return (
    <Panel
      heading="User access"
      subheading="Give people roles. You can also hand out a single view tag without a role. Admin accounts have everything and aren't listed."
      actions={
        abilities.usersUpdate && people.length > 0 && cols > 0 ? (
          <>
            {dirty && <span className="text-xs text-warning">Unsaved changes</span>}
            <Button type="submit" form="user-access" disabled={pending || !dirty} size="sm">
              {pending ? "Saving…" : "Save access"}
            </Button>
          </>
        ) : undefined
      }
    >
      {(state.error || state.success) && (
        <div className="px-6 pt-4"><Notice error={state.error} success={state.success} /></div>
      )}
      <form
        id="user-access"
        key={JSON.stringify(people.map((u) => [u.username, u.roles, u.permissions]))}
        action={async (fd) => {
          await action(fd);
          setDirty(false);
        }}
        onChange={() => setDirty(true)}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className="sticky left-0 z-10 bg-surface px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-fg-subtle border-b border-r border-line">
                  User
                </th>
                {config.roles.map((r, i) => (
                  <th key={r.id} title={r.id} className={`px-3 py-2 text-xs font-medium text-fg-muted border-b border-line whitespace-nowrap text-center ${i === 0 ? "border-l" : ""}`}>
                    {r.label}
                    <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">role</span>
                  </th>
                ))}
                {config.permissions.map((p, i) => (
                  <th key={p.id} title={p.id} className={`px-3 py-2 text-xs font-medium text-fg-muted border-b border-line whitespace-nowrap text-center ${i === 0 ? "border-l" : ""}`}>
                    {p.label}
                    <span className="block text-[10px] uppercase tracking-wider text-fg-subtle">tag</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {people.length === 0 ? (
                <EmptyRow colSpan={1 + cols}>No non-admin users.</EmptyRow>
              ) : cols === 0 ? (
                <EmptyRow colSpan={1}>Create a role or view tag first.</EmptyRow>
              ) : (
                people.map((u) => {
                  const roles = u.roles ?? [];
                  const perms = u.permissions ?? [];
                  return (
                    <tr key={u.username} className={ROW}>
                      <td className={STICKY_TD}>
                        <input type="hidden" name="users" value={u.username} />
                        <span className="font-medium text-fg">{u.username}</span>
                        {u.disabled && <span className="ml-2"><Badge label="Disabled" variant="red" /></span>}
                      </td>
                      {config.roles.map((r, i) => {
                        const has = roles.includes(r.id);
                        // You can always take a role away; adding needs you to hold what it grants.
                        const disabled = !editable(u) || (!has && !grantable(r));
                        return (
                          <td key={r.id} className={`${CELL} ${i === 0 ? "border-l border-line" : ""}`}>
                            <input
                              type="checkbox"
                              name="grant"
                              value={`${u.username}|role|${r.id}`}
                              defaultChecked={has}
                              disabled={disabled}
                              title={disabled && !has ? "Grants things you don't hold" : undefined}
                              aria-label={`${u.username}: role ${r.label}`}
                              className={CHECKBOX}
                            />
                            {disabled && has && <input type="hidden" name="grant" value={`${u.username}|role|${r.id}`} />}
                          </td>
                        );
                      })}
                      {config.permissions.map((p, i) => (
                        <td key={p.id} className={`${CELL} ${i === 0 ? "border-l border-line" : ""}`}>
                          <input
                            type="checkbox"
                            name="grant"
                            value={`${u.username}|perm|${p.id}`}
                            defaultChecked={perms.includes(p.id)}
                            disabled={!editable(u)}
                            aria-label={`${u.username}: tag ${p.label}`}
                            className={CHECKBOX}
                          />
                        </td>
                      ))}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </form>
    </Panel>
  );
}

// ── Effective access ──────────────────────────────────────────────────────────

function EffectiveAccessMatrix({ rows, config }: { rows: EffectiveAccess[]; config: PermissionsConfig }) {
  const tags = config.permissions;
  return (
    <Panel
      heading="Who can do what"
      subheading="What each person ends up with from their account type, roles and direct tags. Hover a dot to see where it comes from. Admin rights also depend on the IP allowlist in Settings."
    >
      {rows.length === 0 ? (
        <p className="px-6 py-6 text-sm text-fg-subtle">No users.</p>
      ) : (
        <>
          <SubHeading title="Sees" hint="Untagged pages are visible to everyone and aren't shown." />
          <Table>
            <TagHeader rowLabel="User" tags={tags} />
            <tbody>
              {rows.map((r) => (
                <tr key={r.username} className={`${ROW} ${r.disabled ? "opacity-50" : ""}`}>
                  <EffectiveName row={r} />
                  {tags.length === 0 && <td className={`${CELL} border-l border-line`} />}
                  {tags.map((t) => (
                    <Mark
                      key={t.id}
                      on={!r.disabled && (r.seesAll || t.id in r.permissions)}
                      source={tagSource(r, t.id)}
                      edge="border-l border-line"
                    />
                  ))}
                </tr>
              ))}
            </tbody>
          </Table>

          <SubHeading title="Can change" />
          <Table>
            <MatrixHeader rowLabel="User" />
            <tbody>
              {rows.map((r) => (
                <tr key={r.username} className={`${ROW} ${r.disabled ? "opacity-50" : ""}`}>
                  <EffectiveName row={r} />
                  {CAPABILITY_COLUMNS.map(({ cap, help }, i) =>
                    help ? (
                      <Mark key={cap} on={!r.disabled && cap in r.capabilities} source={r.capabilities[cap]} edge={groupEdge(i)} />
                    ) : (
                      <NotApplicable key={cap} edge={groupEdge(i)} />
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </Table>
          <MatrixLegend />
        </>
      )}
    </Panel>
  );
}

function EffectiveName({ row }: { row: EffectiveAccess }) {
  return (
    <td className={STICKY_TD}>
      <span className="font-medium text-fg">{row.username}</span>
      <span className="ml-2">
        {row.isAdmin ? (
          <Badge label="Admin" variant="brand" />
        ) : row.disabled ? (
          <Badge label="Disabled" variant="red" />
        ) : row.seesAll ? (
          <Badge label="Sees every page" title="Has Pages → Read or the Admin read-only tag" />
        ) : null}
      </span>
    </td>
  );
}

/** Where a person's access to a tag comes from, for the hover text. */
function tagSource(row: EffectiveAccess, tag: string): string | undefined {
  if (row.isAdmin) return "admin";
  if (tag in row.permissions) return row.permissions[tag];
  return row.seesAll ? "sees every page" : undefined;
}

// ── Main ──────────────────────────────────────────────────────────────────────

interface Props {
  config: PermissionsConfig;
  users: PublicUser[];
  effective: EffectiveAccess[];
  usage: Record<string, PermissionUsage>;
  abilities: PermissionAbilities;
}

export default function PermissionsManager({ config, users, effective, usage, abilities }: Props) {
  return (
    <>
      <PermissionsTable config={config} usage={usage} abilities={abilities} />
      <RoleMatrix config={config} abilities={abilities} />
      {abilities.usersRead && <UserAccessMatrix config={config} users={users} abilities={abilities} />}
      {abilities.usersRead && <EffectiveAccessMatrix rows={effective} config={config} />}
    </>
  );
}
