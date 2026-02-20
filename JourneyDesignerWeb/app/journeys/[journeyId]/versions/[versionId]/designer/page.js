import DesignerClient from './designer-client';

export default function DesignerPage({ params }) {
  const { journeyId, versionId } = params;
  return <DesignerClient journeyId={journeyId} versionId={versionId} />;
}
