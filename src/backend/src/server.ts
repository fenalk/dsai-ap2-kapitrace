import { loadApp } from './load-app';

const app = loadApp();
const PORT = Number(process.env.PORT || 4000);
app.listen(PORT, () => console.log(`KapiTrace Backend listening on port ${PORT}`));
