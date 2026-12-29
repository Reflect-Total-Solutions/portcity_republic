import SnapshotView from '@/components/profit-loss/SnapshotView';

export default async function CarnivalSnapshotPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <SnapshotView key={id} id={id} />;
}
