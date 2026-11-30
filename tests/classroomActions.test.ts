import {describe,it,expect,vi} from 'vitest';
import {approveClassroomProposal,openAttendanceCard} from '../services/classroomActions';
import {useStore} from '../store';
describe('teacher approval boundary',()=>{
 it('publishes nothing until approval, then queues a declarative widget',()=>{
  useStore.setState({actionQueue:[],proposals:[{id:'p',kind:'answer',title:'Answer',body:'Original teaching explanation.',citations:[]}],citations:[]});
  expect(useStore.getState().actionQueue).toHaveLength(0);expect(approveClassroomProposal('p')).toBe(true);
  expect(useStore.getState().actionQueue[0].payload.componentType).toBe('DOCUMENT_PAGE');expect(useStore.getState().proposals).toHaveLength(0);
 });
 it('rejects executable app proposals',()=>{
  useStore.setState({actionQueue:[],proposals:[{id:'unsafe',kind:'activity',title:'App',body:'',citations:[],boardCall:{name:'add_component',args:{componentType:'INTERACTIVE_APP'}}}]});
  expect(approveClassroomProposal('unsafe')).toBe(false);expect(useStore.getState().actionQueue).toHaveLength(0);
 });
});

it('queues and focuses a private attendance card without secure-context UUID support', () => {
  const original = useStore.getState();
  vi.stubGlobal('crypto', { getRandomValues: crypto.getRandomValues.bind(crypto) });
  try {
    useStore.setState({ actionQueue: [], domElements: {}, isViewerUrl: false });
    expect(openAttendanceCard()).toBe(false);
    expect(useStore.getState().actionQueue[0]).toMatchObject({
      id: expect.stringMatching(/^[a-f0-9]{32}$/),
      payload: { componentType: 'ATTENDANCE', config: { students: [] }, focus: true },
    });
  } finally {
    vi.unstubAllGlobals();
    useStore.setState({ actionQueue: original.actionQueue, domElements: original.domElements, isViewerUrl: original.isViewerUrl });
  }
});
