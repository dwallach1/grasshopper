/** Rail (desk) and glass tab bar (phone) for the Tide and Mind routes. Same links as the home shell. */

type Here = 'home' | 'tide' | 'mind';

export function V2Nav({ here }: { readonly here: Here }) {
  const current = (name: Here) => (name === here ? ('page' as const) : undefined);
  return (
    <>
      <nav className="v2-rail" aria-label="Desk" data-region="rail">
        <span className="v2-mark" aria-hidden="true"><i /></span>
        <a href="/v2" aria-current={current('home')} aria-label="Home"><span className="v2-ico v2-ico-home" /></a>
        <a href="/tide?ui=v2" aria-current={current('tide')} aria-label="Tide"><span className="v2-ico v2-ico-tide" /></a>
        <a href="/mind?ui=v2" aria-current={current('mind')} aria-label="Mind"><span className="v2-ico v2-ico-mind" /></a>
      </nav>
      <nav className="v2-tabbar v2-glass" aria-label="Desk">
        <a href="/v2" aria-current={current('home')}>Home</a>
        <a href="/tide?ui=v2" aria-current={current('tide')}>Tide</a>
        <a href="/mind?ui=v2" aria-current={current('mind')}>Mind</a>
        <a href="/v2#command" aria-label="Command">⌘</a>
      </nav>
    </>
  );
}
