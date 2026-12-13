import OfficialLetters from './OfficialLetters';
export default function FACOfficialLetters({ embedded }: { embedded?: boolean } = {}) {
  return <OfficialLetters
    mode="fac"
    embedded={embedded}
    heading={embedded ? { title: 'FAC Official Letter', subtitle: 'FAC official correspondence' } : undefined}
  />;
}
