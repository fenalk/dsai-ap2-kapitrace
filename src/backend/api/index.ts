// Vercel Function entrypoint (SPEC-FDE 009, E1): vercel.json rewrites every path here.
// The Express app is the request handler; Vercel does not call listen().
import { loadApp } from '../src/load-app';

export default loadApp();
