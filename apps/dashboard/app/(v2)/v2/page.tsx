import { WaterlineHome } from '../../../components/v2/shell/home';
import { readShellHome } from '../../../components/v2/shell/home-model';
import fixture from '../../../components/v2/shell/fixture/desk-2026-12-14.json';

export const dynamic = 'force-static';

export const metadata = {
  title: 'Orrery',
  description: 'Distance to the line. Every figure is a stored value.',
};

export default function V2HomePage() {
  const home = readShellHome(fixture);
  return <WaterlineHome home={home} />;
}
