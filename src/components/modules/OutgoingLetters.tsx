import OfficialLetters from './OfficialLetters';
export default function OutgoingLetters({ embedded }: { embedded?: boolean } = {}) {
  return <OfficialLetters
    mode="outgoing"
    embedded={embedded}
    heading={embedded ? { title: 'Outgoing Letters', subtitle: 'FAC official correspondence' } : undefined}
  />;
}
