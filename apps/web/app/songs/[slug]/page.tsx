import { SongPage } from '@/components/SongPage';

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  return <SongPage slug={(await params).slug} />;
}
