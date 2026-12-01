/* ADHONEP-SC · Supabase SIMULADO para os testes de tela.
 * Intercepta tudo que o navegador pediria ao Supabase e responde com dados fictícios.
 * Nada sai para a internet: nunca toca a produção e nunca usa senha real. */
const fs = require('fs');
const path = require('path');

const RAIZ = path.resolve(__dirname, '../..');
const SC = JSON.parse(fs.readFileSync(path.join(RAIZ, 'beta/data/mun/SC.json'), 'utf8'));
const muni = SC.map((m, i) => ({ id: i + 1, name: m.n, ibge_code: String(m.id), state_code: 'SC' }));
const idDe = (n) => (muni.find((m) => m.name === n) || muni[0]).id;
const regioes = [[1, 'Florianópolis'], [2, 'Vale do Itajaí'], [3, 'Norte'], [4, 'Oeste']]
  .map(([id, name]) => ({ id, name, is_active: true, state_code: 'SC', description: '', director_name: '' }));
const regiaoMun = muni.map((m, i) => ({ id: i + 1, municipality_id: m.id, region_id: (i % 4) + 1, valid_until: null }));
const capitulos = [['Florianópolis', 1], ['Blumenau', 2], ['Joinville', 3], ['Brusque', 2], ['Chapecó', 4], ['Itajaí', 2]]
  .map(([c, r], i) => ({ id: i + 1, name: 'TESTE ' + c, chapter_number: 100 + i, municipality_id: idDe(c), region_id: r, address: 'Rua Central, 100',
    status: 'active', is_public: true, state_code: 'SC', country_iso3: 'BRA', president_name: 'Presidente ' + (i + 1), vice_president_name: '', city: c }));
const dia = (n) => new Date(Date.now() + n * 864e5).toISOString();
const eventos = [[1, 'TESTE Jantar de lideranças', 2], [3, 'TESTE Café de negócios', 5], [4, 'TESTE Workshop', 12]]
  .map(([ch, t, d], i) => ({ id: i + 1, chapter_id: ch, title: t, event_type: 'dinner', description: 'Encontro de teste.', starts_at: dia(d), ends_at: null,
    venue_name: 'Centro de Eventos', address: 'Rua A, 1', municipality_id: capitulos[ch - 1].municipality_id, status: 'scheduled', is_published: true, public_contact: '', image_url: null }));
const comunicados = [
  { id: 1, title: 'TESTE Aviso estadual', category: 'Geral', summary: 'Para todo o estado', body: 'Texto', scope: 'state', region_id: null, published_at: dia(-1) },
  { id: 2, title: 'TESTE Aviso Vale do Itajaí', category: 'Região', summary: 'Só do Vale', body: 'Texto', scope: 'regional', region_id: 2, published_at: dia(-1) },
  { id: 3, title: 'TESTE Aviso Oeste', category: 'Região', summary: 'Só do Oeste', body: 'Texto', scope: 'regional', region_id: 4, published_at: dia(-1) },
];

/* Configurações do sistema simuladas (os testes podem mudar e devolver depois) */
const CONFIG = { lancamento: null, alerta_mandato_dias: [60, 30] };
/* Designações (secretário / representante de campo) simuladas */
const DELEG = [];
/* Atas de eleição de diretoria simuladas (v3.26) */
const ELEICOES = [], ELEITOS = [];

/* Perfis fictícios: papel → designações (o capítulo 4 "Brusque" fica na região 2 "Vale do Itajaí") */
const PERFIS = {
  state_admin: [{ role: 'state_admin', is_active: true, region_id: null, chapter_id: null }],
  state_director: [{ role: 'state_director', is_active: true, region_id: null, chapter_id: null }],
  regional_director: [{ role: 'regional_director', is_active: true, region_id: 2, chapter_id: null }],
  chapter_president: [{ role: 'chapter_president', is_active: true, region_id: null, chapter_id: 4 }],
  member: [{ role: 'member', is_active: true, region_id: null, chapter_id: 4 }],
};

function json(r, x, status = 200) {
  return r.fulfill({ status, contentType: 'application/json',
    headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify(x) });
}

/* Liga o simulador numa página. Devolve o registro de pedidos (para os testes conferirem o que foi enviado). */
async function simular(page, papel) {
  const log = [];
  await page.route('https://ayrdfetnscrfrlcssiua.supabase.co/**', async (r) => {
    const req = r.request(), u = new URL(req.url()), p = u.pathname, m = req.method();
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } });
    let corpo = null; try { corpo = req.postData() ? JSON.parse(req.postData()) : null; } catch (e) { corpo = req.postData(); }
    log.push({ m, p, q: u.search, corpo });
    if (p.endsWith('/auth/v1/token') && corpo && corpo.password === 'senha-errada') return json(r, { error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400);
    if (p.endsWith('/auth/v1/token')) return json(r, { access_token: 'token-de-teste', refresh_token: 'rt', expires_in: 3600, user: { id: 'u-teste', email: 'teste@teste.invalid' } });
    if (p.endsWith('/auth/v1/user')) return json(r, { id: 'u-teste', email: 'teste@teste.invalid' });
    if (p.endsWith('/user_roles')) return json(r, papel ? PERFIS[papel] : []);
    if (p.endsWith('/profiles')) return json(r, [{ id: 'u-teste', full_name: 'Pessoa de Teste', phone: '' }]);
    if (p.endsWith('/municipalities')) {
      if (!/boundary_geojson/.test(u.search)) return json(r, muni);
      // mapa: limites municipais a partir do SC.json local, paginado como no banco
      const off = Number(u.searchParams.get('offset') || 0), lim = Number(u.searchParams.get('limit') || 1000);
      return json(r, muni.slice(off, off + lim).map((m, i) => ({ ...m, boundary_geojson: { type: 'MultiPolygon',
        coordinates: SC[off + i].p.map((ring) => [ring.map((pt) => [pt[0] / 1000, pt[1] / 1000])]) } })));
    }
    if (p.endsWith('/adh_config')) return json(r, Object.keys(CONFIG).map((key) => ({ key, value: CONFIG[key] })));
    if (p.endsWith('/rpc/adh_config_set')) return json(r, corpo && corpo.p_value);
    if (p.endsWith('/rpc/adh_capitulos_com_presidente')) return json(r, [1, 2, 3, 4]);   // 5 (Chapecó) e 6 (Itajaí) sem presidente com login
    if (p.endsWith('/rpc/adh_delegation_list')) return json(r, DELEG);
    if (p.endsWith('/rpc/adh_delegation_create')) {
      if (!corpo || /ninguem/.test(corpo.p_email)) return json(r, { code: 'P0001', message: 'Não existe conta com esse e-mail. Peça para a pessoa se cadastrar primeiro.' }, 400);
      DELEG.push({ id: DELEG.length + 100, kind: corpo.p_kind, delegator_id: 'u-teste', delegator_name: 'Pessoa de Teste', delegate_id: 'u-outro', delegate_name: 'TESTE Secretária', delegate_email: corpo.p_email, created_at: dia(0) });
      return json(r, DELEG[DELEG.length - 1].id);
    }
    if (p.endsWith('/rpc/adh_delegation_end')) { const i = DELEG.findIndex((d) => d.id === (corpo && corpo.p_id)); if (i >= 0) DELEG.splice(i, 1); return json(r, null); }
    if (p.endsWith('/adh_elections')) {
      const id = Number((u.searchParams.get('id') || '').replace('eq.', ''));
      if (m === 'GET') return json(r, ELEICOES);
      if (m === 'POST') { const row = { id: 500 + ELEICOES.length, status: 'rascunho', created_at: dia(0), ...(corpo || {}) }; ELEICOES.unshift(row); return json(r, [row], 201); }
      const i = ELEICOES.findIndex((e) => e.id === id);
      if (m === 'PATCH') { if (i < 0) return json(r, []); Object.assign(ELEICOES[i], corpo || {}); return json(r, [ELEICOES[i]]); }
      if (m === 'DELETE') { if (i >= 0) ELEICOES.splice(i, 1); return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' }); }
    }
    if (p.endsWith('/adh_election_members')) {
      if (m === 'GET') { const eid = Number((u.searchParams.get('election_id') || '').replace('eq.', '')); return json(r, ELEITOS.filter((x) => x.election_id === eid)); }
      if (m === 'POST') {
        (Array.isArray(corpo) ? corpo : [corpo]).forEach((n) => { const i = ELEITOS.findIndex((x) => x.election_id === n.election_id && x.cargo === n.cargo); if (i >= 0) Object.assign(ELEITOS[i], n); else ELEITOS.push({ id: 900 + ELEITOS.length, ...n }); });
        return r.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' }, body: '' });
      }
    }
    if (p.endsWith('/rpc/adh_election_submit')) {
      const e = ELEICOES.find((x) => x.id === (corpo && corpo.p_id));
      if (!e || !e.moderator_name) return json(r, { code: 'P0001', message: 'Informe o nome do moderador da eleição.' }, 400);
      e.status = 'enviada'; return json(r, 'enviada');
    }
    if (p.endsWith('/rpc/adh_election_decide')) {
      const e = ELEICOES.find((x) => x.id === (corpo && corpo.p_id));
      if (!e) return json(r, { code: 'P0001', message: 'Ata não encontrada.' }, 400);
      e.status = corpo.p_approve ? 'aprovada' : 'recusada'; e.decision_notes = corpo.p_notes; e.decided_at = dia(0); return json(r, e.status);
    }
    if (p.endsWith('/regions')) return json(r, regioes);
    if (p.endsWith('/region_municipalities')) return json(r, regiaoMun);
    if (p.endsWith('/chapters')) return json(r, capitulos);
    if (p.endsWith('/events')) return json(r, eventos);
    if (p.endsWith('/public_announcements')) return json(r, comunicados);
    if (p.endsWith('/public_chapter_contacts')) return json(r, capitulos.map((c) => ({ chapter_id: c.id, president_phone: '' })));
    if (p.includes('/functions/v1/')) {   // função de usuários (rapid-responder)
      const acao = corpo && corpo.action;
      if (acao === 'deletion_requests') return json(r, { ok: true, requests: papel === 'state_admin' ? [{ id: 1, user_id: 'u-sair', email: 'quer.sair@teste.invalid', created_at: dia(-2), full_name: 'TESTE Pessoa que pediu exclusão' }] : [] });
      return json(r, { ok: true });
    }
    if (p.includes('/storage/v1/object/sign/')) return json(r, { signedURL: '/object/sign/' + p.split('/object/sign/')[1] + '?token=teste' });
    if (p.includes('/storage/v1/object/') && m === 'POST') return json(r, { Key: p.split('/storage/v1/object/')[1] });
    if (p.endsWith('/chapter_reports') && (m === 'POST' || m === 'PATCH')) return json(r, [{ id: 77, ...(corpo || {}) }], 201);
    if (p.endsWith('/rpc/adh_request_account_deletion')) return json(r, { ok: true, admin: false });
    if (p.endsWith('/rpc/adh_my_ranking_access')) return json(r, papel === 'state_admin' || papel === 'state_director' ? 'state' : papel === 'regional_director' ? 'region' : 'none');
    if (p.endsWith('/rpc/adh_ranking')) return json(r, { month: '2026-10-01', chapters: [], regions: [], settings: {} });
    if (p.includes('/rpc/')) return json(r, null);
    if (m === 'POST') return r.fulfill({ status: 201, headers: { 'access-control-allow-origin': '*' }, body: '' });
    if (m === 'PATCH' || m === 'DELETE') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' });
    return json(r, []);
  });
  // qualquer outro endereço externo também não sai (fontes, mapas etc.)
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)(?!ayrdfetnscrfrlcssiua).*/, (r) => r.fulfill({ status: 204, body: '' }));
  return log;
}

module.exports = { simular, PERFIS, regioes, capitulos, comunicados, eventos, CONFIG, DELEG, ELEICOES, ELEITOS };
