import { EditorPage } from './ui/Editor';
import { Home } from './ui/Home';
import { NewBoard } from './ui/NewBoard';
import { useRoute } from './ui/route';

export function App() {
  const route = useRoute();
  const id = /^\/plade\/(.+)$/.exec(route)?.[1];
  if (id) return <EditorPage key={id} id={id} />;
  return route === '/ny' ? <NewBoard /> : <Home />;
}
