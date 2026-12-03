/** Plain-language explanation at the top of Roles & permissions. */

const STEPS: { title: string; body: React.ReactNode }[] = [
  {
    title: "Make a view tag",
    body: <>A label such as <code className="font-mono text-fg">media</code>, in <em>View tags</em> below.</>,
  },
  {
    title: "Tag what you want to hide",
    body: <>A page (its tab menu → <em>Required view tags</em>) or a widget (its <em>Permissions</em> tab). Only people holding the tag see it.</>,
  },
  {
    title: "Put the tag in a role",
    body: <>In <em>Roles</em>, tick what the role can see. Optionally tick admin areas it can change.</>,
  },
  {
    title: "Give the role to people",
    body: <>In <em>User access</em>. Check the result in <em>Who can do what</em>.</>,
  },
];

const NOTES: React.ReactNode[] = [
  <>Pages and widgets with <strong className="text-fg font-medium">no tags</strong> are visible to everyone, guests too (unless Settings requires sign-in).</>,
  <>With <strong className="text-fg font-medium">several tags</strong>, people need all of them, not just one.</>,
  <><strong className="text-fg font-medium">Seeing and changing are separate.</strong> Tags only hide pages. Admin areas (R W U D) only control the admin screens and editing.</>,
  <><strong className="text-fg font-medium">Admin accounts</strong> see and change everything, so they aren&apos;t listed under User access.</>,
  <>The built-in <em>Admin read-only</em> tag and the <em>Pages → Read</em> right both show <strong className="text-fg font-medium">every page</strong>, whatever its tags. Admins signing in from outside the IP allowlist get only Admin read-only.</>,
];

export default function AccessGuide() {
  return (
    <section className="rounded-xl bg-surface border border-line px-6 py-5 space-y-5">
      <div>
        <h2 className="text-base font-semibold text-fg">How access works</h2>
        <p className="text-sm text-fg-muted mt-0.5">
          Two separate things: <strong className="text-fg font-medium">what people can see</strong> (view tags on pages
          and widgets) and <strong className="text-fg font-medium">what they can change</strong> (admin areas). A role
          bundles both, and you give roles to people.
        </p>
      </div>

      <ol className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title} className="flex gap-3 rounded-lg border border-line bg-surface-2/50 p-3">
            <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-brand/15 text-xs font-semibold text-brand">
              {i + 1}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">{s.title}</p>
              <p className="text-xs text-fg-muted mt-0.5 leading-relaxed">{s.body}</p>
            </div>
          </li>
        ))}
      </ol>

      <details className="group">
        <summary className="cursor-pointer select-none text-sm font-medium text-fg-muted hover:text-fg">
          Good to know
        </summary>
        <ul className="mt-2 space-y-1.5 list-disc pl-5 text-xs text-fg-muted leading-relaxed">
          {NOTES.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      </details>
    </section>
  );
}
