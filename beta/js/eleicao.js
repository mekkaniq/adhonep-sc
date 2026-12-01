/* ADHONEP-SC · Eleição de diretoria (pacote 3 "Modo Eleição", banco v3.26, claude v1.19)
   Segue o "Formulário de Eleição de Diretoria" oficial (docs/modelos-oficiais/formulario-eleicao-diretoria.jpg).
   - O presidente/secretário (ou coordenador, na diretoria de apoio dele) preenche a ata e envia ao diretor regional.
   - O diretor regional (ou estadual/administrador) aprova ou devolve para correção.
   - Só depois de aprovada a diretoria nova passa a valer: mandatos registrados e presidente/vice do capítulo trocados.
   - Imprime no layout do papel, em duas vias (1ª sede internacional, 2ª arquivo do capítulo).
   CPF e endereço: só a diretoria vê (o banco garante; sócio e público não). O "fax" do papel virou "informação adicional". */
(function () {
  'use strict';
  var CARGOS = ['presidente', 'vice1', 'vice2', 'sec1', 'sec2', 'tes1', 'tes2', 'dir_socios', 'voz'];
  var BOARDS = ['homens', 'feminino', 'jovem'];
  var BOARD_NOME = { homens: 'Diretoria do capítulo (homens)', feminino: 'Apoio Feminino', jovem: 'Apoio Jovem' };
  /* nomes exatamente como no papel: [homens, feminino, jovem] */
  var PAPEL = {
    presidente: ['PRESIDENTE', 'COORDENADORA APOIO FEMININO', 'COORDENADOR(A) APOIO JOVEM'],
    vice1: ['1º VICE-PRESIDENTE', '1ª VICE-COORDENADORA APOIO FEMININO', '1º VICE-COORDENADOR(A) APOIO JOVEM'],
    vice2: ['2º VICE-PRESIDENTE', '2ª VICE-COORDENADORA APOIO FEMININO', '2º VICE-COORDENADOR(A) APOIO JOVEM'],
    sec1: ['1º SECRETÁRIO', '1º SECR. APOIO FEMININO', '1º SECR. APOIO JOVEM'],
    sec2: ['2º SECRETÁRIO', '2º SECR. APOIO FEMININO', '2º SECR. APOIO JOVEM'],
    tes1: ['1º TESOUREIRO', '1º TESOUR. APOIO FEMININO', '1º TESOUR. APOIO JOVEM'],
    tes2: ['2º TESOUREIRO', '2º TESOUR. APOIO FEMININO', '2º TESOUR. APOIO JOVEM'],
    dir_socios: ['DIRETOR DE SÓCIOS', 'DIRETORA DE SÓCIAS', 'DIRETOR(A) DE SÓCIOS JOVEM'],
    voz: ['HOMEM-VOZ', 'MULHER-VOZ', 'JOVEM-VOZ']
  };
  var TELA = {
    presidente: ['Presidente', 'Coordenadora de Apoio Feminino', 'Coordenador(a) de Apoio Jovem'],
    vice1: ['1º Vice-presidente', '1ª Vice-coordenadora', '1º Vice-coordenador(a)'],
    vice2: ['2º Vice-presidente', '2ª Vice-coordenadora', '2º Vice-coordenador(a)'],
    sec1: ['1º Secretário', '1ª Secretária', '1º Secretário(a)'],
    sec2: ['2º Secretário', '2ª Secretária', '2º Secretário(a)'],
    tes1: ['1º Tesoureiro', '1ª Tesoureira', '1º Tesoureiro(a)'],
    tes2: ['2º Tesoureiro', '2ª Tesoureira', '2º Tesoureiro(a)'],
    dir_socios: ['Diretor de sócios', 'Diretora de sócias', 'Diretor(a) de sócios jovem'],
    voz: ['Homem-voz', 'Mulher-voz', 'Jovem-voz']
  };
  var CAMPOS = [['nome', 'Nome completo', 'span2'], ['cpf', 'CPF'], ['telefone', 'Telefone'], ['email', 'E-mail', 'span2'],
    ['endereco', 'Endereço', 'span2'], ['bairro', 'Bairro'], ['cidade', 'Cidade'], ['cep', 'CEP'], ['uf', 'UF'],
    ['info_adicional', 'Informação adicional', 'span2']];
  var STATUS = { rascunho: ['Rascunho', 'reactivation'], enviada: ['Aguardando o diretor regional', 'activation'],
    aprovada: ['Aprovada', 'active'], recusada: ['Devolvida para correção', 'inactive'] };

  var lista = [], caps = [], regioes = {}, atual = null, membros = {};
  function $(id) { return document.getElementById(id); }
  function E(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function aviso(m) { if (typeof toast === 'function') toast(m); }
  function perfil() { return (typeof adhProfile !== 'undefined' && adhProfile) ? adhProfile : null; }
  function papel() { var p = perfil(); return p ? p.role : null; }
  function idx(b) { return Math.max(0, BOARDS.indexOf(b)); }
  function dataBR(d) { if (!d) return ''; var x = String(d).slice(0, 10).split('-'); return x.length === 3 ? x[2] + '/' + x[1] + '/' + x[0] : d; }
  function msgErro(e) { return String((e && e.message) || e || 'Erro').replace(/^.*?(Informe|Esta ata|Só |Sem permissão|Ata não|Escreva|Entre na)/, '$1'); }

  /* ---- quem pode o quê (o banco confere de novo; aqui é só para a tela) ---- */
  function boardsPermitidos() {
    var p = perfil(); if (!p) return [];
    if (p.role !== 'coordinator') return BOARDS.slice();
    return /feminino/i.test(p.label || '') ? ['feminino'] : ['jovem'];
  }
  function podePreencherCap(c) {
    var p = perfil(); if (!p || !c) return false;
    if (p.role === 'state_admin' || p.role === 'state_director') return true;
    if (p.role === 'regional_director') return (p.regionIds || []).map(String).indexOf(String(c.region_id)) >= 0;
    if (p.role === 'chapter_president' || p.role === 'coordinator') return (p.chapterIds || []).map(String).indexOf(String(c.id)) >= 0;
    return false;
  }
  function podeDecidir(e) {
    var p = perfil(); if (!p || !e) return false;
    if (p.role === 'state_admin' || p.role === 'state_director') return true;
    var c = capDe(e.chapter_id);
    return p.role === 'regional_director' && !!c && (p.regionIds || []).map(String).indexOf(String(c.region_id)) >= 0;
  }
  function podeEditar(e) { return !!e && (e.status === 'rascunho' || e.status === 'recusada') && podePreencherCap(capDe(e.chapter_id)) && boardsPermitidos().indexOf(e.board) >= 0; }
  function capDe(id) { for (var i = 0; i < caps.length; i++) if (String(caps[i].id) === String(id)) return caps[i]; return null; }

  /* página no menu para quem é da diretoria */
  if (typeof rolePermissions === 'function') {
    var _rp = rolePermissions;
    rolePermissions = function (r) {
      var p = _rp(r), role = papel();
      if (!p || !role) return p;
      if (['state_admin', 'state_director', 'regional_director', 'chapter_president', 'coordinator'].indexOf(role) >= 0 && p.pages.indexOf('elections') < 0)
        p = { pages: p.pages.concat(['elections']), edit: p.edit.slice() };
      return p;
    };
  }

  /* ---- dados ---- */
  async function carregar() {
    var r = await Promise.all([
      adhFetch('/rest/v1/adh_elections?select=*&order=created_at.desc&limit=500'),
      adhFetch('/rest/v1/chapters?select=id,name,chapter_number,address,city,region_id,state_code&order=name.asc&limit=2000').catch(function () { return []; }),
      adhFetch('/rest/v1/regions?select=id,name,director_name&limit=500').catch(function () { return []; })
    ]);
    lista = Array.isArray(r[0]) ? r[0] : [];
    caps = Array.isArray(r[1]) ? r[1] : [];
    regioes = {}; (Array.isArray(r[2]) ? r[2] : []).forEach(function (x) { regioes[String(x.id)] = x; });
    contador();
  }
  function contador() {
    var n = lista.filter(function (e) { return e.status === 'enviada' && podeDecidir(e); }).length;
    var el = $('electionNavCount'); if (el) el.textContent = n ? String(n) : '';
  }
  async function carregarMembros(id) {
    var r = await adhFetch('/rest/v1/adh_election_members?select=*&election_id=eq.' + Number(id) + '&limit=20');
    membros = {}; (Array.isArray(r) ? r : []).forEach(function (m) { membros[m.cargo] = m; });
  }

  /* ---- lista ---- */
  function renderLista() {
    var box = $('elBox'); if (!box) return;
    var nb = $('elNewBtn'); if (nb) nb.hidden = !caps.some(podePreencherCap);
    var pend = lista.filter(function (e) { return e.status === 'enviada' && podeDecidir(e); });
    var h = '';
    if (pend.length) h += '<div class="notice el-pend"><strong>' + pend.length + ' ata(s) aguardando a sua aprovação.</strong> Abra para conferir e aprovar ou devolver.</div>';
    if (!lista.length) h += '<div class="panel"><p class="empty">Nenhuma ata de eleição registrada ainda.' + (caps.some(podePreencherCap) ? ' Use "Nova ata de eleição" para preencher a primeira.' : '') + '</p></div>';
    else {
      h += '<div class="panel"><div class="tablewrap"><table><thead><tr><th>Capítulo</th><th>Diretoria</th><th>Data da eleição</th><th>Situação</th><th></th></tr></thead><tbody>';
      lista.forEach(function (e) {
        var c = capDe(e.chapter_id), st = STATUS[e.status] || [e.status, ''];
        h += '<tr><td><strong>' + E(c ? c.name : 'Capítulo #' + e.chapter_id) + '</strong></td><td>' + E(BOARD_NOME[e.board] || e.board) + '</td><td>' + E(dataBR(e.election_date) || '—') +
          '</td><td><span class="tag ' + st[1] + '">' + E(st[0]) + '</span></td><td><div class="actions"><button class="btn small" type="button" data-el-abrir="' + e.id + '">' +
          (podeEditar(e) ? 'Continuar' : (e.status === 'enviada' && podeDecidir(e) ? 'Conferir' : 'Abrir')) + '</button><button class="btn small" type="button" data-el-imprimir="' + e.id + '">Imprimir</button></div></td></tr>';
      });
      h += '</tbody></table></div></div>';
    }
    box.innerHTML = h;
  }

  /* ---- formulário ---- */
  function campo(id, label, valor, extra, so) {
    return '<label class="flabel ' + (extra || '') + '">' + E(label) + '<input class="field" id="' + id + '" value="' + E(valor || '') + '"' + (so ? ' readonly' : '') + ' maxlength="300"></label>';
  }
  function renderEditor() {
    var box = $('elBox'); if (!box || !atual) return;
    var e = atual, so = !podeEditar(e) && !!e.id, novo = !e.id, b = idx(e.board), c = capDe(e.chapter_id), st = STATUS[e.status] || ['', ''];
    var nb = $('elNewBtn'); if (nb) nb.hidden = true;
    var opcoesCap = caps.filter(podePreencherCap).map(function (x) { return '<option value="' + x.id + '"' + (String(x.id) === String(e.chapter_id) ? ' selected' : '') + '>' + E(x.name) + '</option>'; }).join('');
    var opcoesBoard = boardsPermitidos().map(function (x) { return '<option value="' + x + '"' + (x === e.board ? ' selected' : '') + '>' + E(BOARD_NOME[x]) + '</option>'; }).join('');
    var h = '<div class="el-top"><button class="btn small" type="button" id="elVoltar">← Voltar à lista</button>' + (e.id ? ' <span class="tag ' + st[1] + '">' + E(st[0]) + '</span>' : '') + '</div>';
    if (e.status === 'recusada' && e.decision_notes) h += '<div class="notice el-devolvida"><strong>Devolvida pelo diretor regional:</strong> ' + E(e.decision_notes) + '</div>';
    if (e.status === 'aprovada') h += '<div class="notice"><strong>Ata aprovada em ' + E(dataBR(e.decided_at)) + '.</strong> A nova diretoria já aparece em Mandatos. Se o presidente mudou, peça ao administrador para trocar o login de presidente.</div>';
    h += '<div class="panel"><h3>Capítulo e diretoria</h3><div class="formgrid">';
    h += novo ? '<label class="flabel">Capítulo<select class="field" id="elCap">' + opcoesCap + '</select></label>'
              : '<label class="flabel">Capítulo<input class="field" value="' + E(c ? c.name : '') + '" readonly></label>';
    h += (novo || !so) && boardsPermitidos().length > 1 ? '<label class="flabel">Diretoria eleita<select class="field" id="elBoard"' + (novo ? '' : ' disabled') + '>' + opcoesBoard + '</select></label>'
              : '<label class="flabel">Diretoria eleita<input class="field" value="' + E(BOARD_NOME[e.board]) + '" readonly></label>';
    h += campo('elNum', 'Nº do capítulo', e.ch_number, '', so) + campo('elEnd', 'Endereço do capítulo', e.ch_address, 'span2', so) +
      campo('elBairro', 'Bairro', e.ch_bairro, '', so) + campo('elCidade', 'Cidade', e.ch_city, '', so) + campo('elCep', 'CEP', e.ch_cep, '', so) + campo('elUf', 'UF', e.ch_uf || 'SC', '', so);
    h += '</div></div>';
    h += '<div class="panel"><h3>Diretoria eleita</h3><p class="sub">Preencha os cargos que tiveram eleição. CPF, endereço e telefone ficam visíveis só para a diretoria — sócios e o público não veem.</p>';
    CARGOS.forEach(function (k, i) {
      var m = membros[k] || {}, nome = (TELA[k] || [])[b];
      h += '<details class="el-cargo"' + (i === 0 || m.nome ? ' open' : '') + '><summary><strong>' + E(nome) + '</strong>' + (m.nome ? ' — ' + E(m.nome) : '') + '</summary><div class="formgrid">';
      CAMPOS.forEach(function (f) { h += campo('elM_' + k + '_' + f[0], f[1], m[f[0]], f[2], so); });
      h += '<label class="flabel el-check"><span><input type="checkbox" id="elM_' + k + '_reeleito"' + (m.reeleito ? ' checked' : '') + (so ? ' disabled' : '') + '> Reeleito(a)</span></label></div></details>';
    });
    h += '</div>';
    var rd = c && regioes[String(c.region_id)] ? regioes[String(c.region_id)].director_name : '';
    h += '<div class="panel"><h3>Eleição</h3><div class="formgrid">' +
      '<label class="flabel">Data da eleição<input class="field" type="date" id="elData" value="' + E((e.election_date || '').slice(0, 10)) + '"' + (so ? ' readonly' : '') + '></label>' +
      '<label class="flabel">Mandato até (se vazio: 1 ano)<input class="field" type="date" id="elFim" value="' + E((e.mandate_end || '').slice(0, 10)) + '"' + (so ? ' readonly' : '') + '></label>' +
      campo('elMod', 'Nome do moderador da eleição', e.moderator_name, '', so) +
      campo('elRd', 'Nome do diretor regional', e.regional_director_name || (novo ? rd : ''), '', so) +
      '<label class="flabel span2">Observações<textarea class="field" id="elObs" rows="2" maxlength="2000"' + (so ? ' readonly' : '') + '>' + E(e.notes || '') + '</textarea></label></div></div>';
    h += '<div class="panel el-acoes"><div class="actions">';
    if (!so) {
      h += '<button class="btn" type="button" id="elSalvar">Salvar rascunho</button>';
      h += '<button class="btn primary" type="button" id="elEnviar">Enviar ao diretor regional</button>';
      if (e.id && e.status === 'rascunho') h += '<button class="btn danger" type="button" id="elDescartar">Descartar rascunho</button>';
    }
    if (e.id) h += '<button class="btn" type="button" id="elImprimir">Imprimir (2 vias)</button>';
    h += '</div>';
    if (e.id && e.status === 'enviada' && podeDecidir(e)) {
      h += '<div class="el-decisao"><h3>Decisão do diretor regional</h3><p class="sub">Ao aprovar, a nova diretoria passa a valer: os mandatos são registrados' +
        (e.board === 'homens' ? ' e o presidente/vice do capítulo são atualizados' : '') + '.</p>' +
        '<label class="flabel">Observação para o capítulo (obrigatória para devolver)<textarea class="field" id="elNota" rows="2" maxlength="2000"></textarea></label>' +
        '<div class="actions"><button class="btn primary" type="button" id="elAprovar">Aprovar ata</button><button class="btn danger" type="button" id="elDevolver">Devolver para correção</button></div></div>';
    }
    h += '</div>';
    box.innerHTML = h;
    window.scrollTo(0, 0);
    var capSel = $('elCap'); if (capSel) capSel.addEventListener('change', preencherCapitulo);
    var bSel = $('elBoard'); if (bSel && novo) bSel.addEventListener('change', function () { ler(); atual.board = bSel.value; renderEditor(); });
    if (novo) preencherCapitulo(true);
  }
  function preencherCapitulo(soVazios) {
    var sel = $('elCap'); if (!sel) return;
    var c = capDe(sel.value); if (!c) return;
    var set = function (id, v) { var el = $(id); if (el && (soVazios !== true || !el.value)) el.value = v || ''; };
    set('elNum', c.chapter_number != null ? String(c.chapter_number) : ''); set('elEnd', c.address); set('elCidade', c.city);
    var r = regioes[String(c.region_id)]; set('elRd', r ? r.director_name : '');
  }
  function val(id) { var el = $(id); return el ? el.value.trim() : ''; }
  function ler() {
    var e = atual;
    if ($('elCap')) e.chapter_id = Number($('elCap').value);
    if ($('elBoard') && !$('elBoard').disabled) e.board = $('elBoard').value;
    e.ch_number = val('elNum'); e.ch_address = val('elEnd'); e.ch_bairro = val('elBairro'); e.ch_city = val('elCidade'); e.ch_cep = val('elCep'); e.ch_uf = val('elUf').toUpperCase().slice(0, 2);
    e.election_date = val('elData') || null; e.mandate_end = val('elFim') || null;
    e.moderator_name = val('elMod'); e.regional_director_name = val('elRd'); e.notes = val('elObs');
    CARGOS.forEach(function (k) {
      var m = membros[k] || { cargo: k };
      CAMPOS.forEach(function (f) { if ($('elM_' + k + '_' + f[0])) m[f[0]] = val('elM_' + k + '_' + f[0]); });
      if (m.uf) m.uf = m.uf.toUpperCase().slice(0, 2);
      var ck = $('elM_' + k + '_reeleito'); if (ck) m.reeleito = ck.checked;
      membros[k] = m;
    });
  }
  async function salvar() {
    ler();
    var e = atual, nulo = function (v) { return v === '' || v == null ? null : v; };
    var corpo = { election_date: e.election_date, mandate_end: e.mandate_end, moderator_name: nulo(e.moderator_name), regional_director_name: nulo(e.regional_director_name),
      ch_number: nulo(e.ch_number), ch_address: nulo(e.ch_address), ch_bairro: nulo(e.ch_bairro), ch_city: nulo(e.ch_city), ch_cep: nulo(e.ch_cep), ch_uf: nulo(e.ch_uf), notes: nulo(e.notes) };
    var r;
    if (!e.id) {
      if (!e.chapter_id) throw new Error('Escolha o capítulo.');
      corpo.chapter_id = e.chapter_id; corpo.board = e.board;
      r = await adhFetch('/rest/v1/adh_elections', { method: 'POST', headers: { Prefer: 'return=representation' }, body: JSON.stringify(corpo) });
    } else {
      r = await adhFetch('/rest/v1/adh_elections?id=eq.' + Number(e.id), { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(corpo) });
    }
    var linha = Array.isArray(r) ? r[0] : r;
    if (!linha || !linha.id) throw new Error('Sem permissão para salvar esta ata.');
    atual = linha;
    var linhas = CARGOS.map(function (k) {
      var m = membros[k] || {}, o = { election_id: linha.id, cargo: k, reeleito: !!m.reeleito };
      CAMPOS.forEach(function (f) { o[f[0]] = nulo(m[f[0]]); });
      return o;
    }).filter(function (o) { return CAMPOS.some(function (f) { return o[f[0]]; }) || o.reeleito || membros[o.cargo] && membros[o.cargo].id; });
    if (linhas.length) await adhFetch('/rest/v1/adh_election_members?on_conflict=election_id,cargo', { method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(linhas) });
    return linha;
  }
  async function acao(fn, okMsg) {
    try { await fn(); if (okMsg) aviso(okMsg); await carregar(); if (atual && atual.id) { atual = lista.filter(function (x) { return x.id === atual.id; })[0] || atual; await carregarMembros(atual.id); renderEditor(); } else renderLista(); }
    catch (e) { aviso(msgErro(e)); }
  }

  /* ---- impressão no layout oficial (2 vias) ---- */
  function htmlImpressao(e, ms) {
    var c = capDe(e.chapter_id) || {}, b = idx(e.board), logo = new URL('assets/logo-colorida.png', location.href).href;
    var cx = function (on) { return '<span class="cx">' + (on ? '✕' : '&nbsp;') + '</span>'; };
    var lin = function (rot, v, cls) { return '<div class="l ' + (cls || '') + '"><span class="r">' + rot + '</span><span class="v">' + E(v || '') + '</span></div>'; };
    var via = function (n) {
      var h = '<section class="via"><header><img src="' + logo + '" alt="ADHONEP"><h1>FORMULÁRIO DE ELEIÇÃO DE DIRETORIA</h1><div class="n">Nº ' + E(e.ch_number || '') + '</div></header>';
      h += '<div class="g">' + lin('NOME DO CAPÍTULO:', c.name, 'w2') + lin('CEP:', e.ch_cep) + lin('UF:', e.ch_uf) + '</div>';
      h += '<div class="g">' + lin('ENDEREÇO:', e.ch_address, 'w2') + lin('CIDADE:', e.ch_city, 'w2') + '</div>';
      h += '<div class="g">' + lin('BAIRRO:', e.ch_bairro, 'w4') + '</div>';
      h += '<h2>DIRETORIA ELEITA</h2>';
      CARGOS.forEach(function (k) {
        var m = ms[k] || {};
        h += '<div class="cargo"><div class="bar">' + PAPEL[k].map(function (t, i) { return '<span>' + cx(i === b && !!m.nome) + ' ' + t + '</span>'; }).join('') +
          '<span class="re">SE REELEITO(A) ' + cx(!!m.reeleito) + '</span></div>';
        h += '<div class="g">' + lin('NOME:', m.nome, 'w2') + lin('CPF:', m.cpf, 'w2') + '</div>';
        h += '<div class="g">' + lin('ENDEREÇO:', m.endereco, 'w2') + lin('CEP:', m.cep) + lin('UF:', m.uf) + '</div>';
        h += '<div class="g">' + lin('BAIRRO:', m.bairro) + lin('CIDADE:', m.cidade) + lin('E-MAIL:', m.email, 'w2') + '</div>';
        h += '<div class="g">' + lin('TEL:', m.telefone) + lin('INFORMAÇÃO ADICIONAL:', m.info_adicional, 'w3') + '</div></div>';
      });
      h += '<div class="g rd">' + lin('NOME DO DIRETOR REGIONAL:', e.regional_director_name, 'w4') + '</div>';
      h += '<div class="ass"><div><span class="v">' + E(e.moderator_name || '') + '</span><span class="r">NOME DO MODERADOR DA ELEIÇÃO</span></div>' +
        '<div><span class="v">&nbsp;</span><span class="r">ASSINATURA DO MODERADOR DA ELEIÇÃO</span></div>' +
        '<div><span class="v">&nbsp;</span><span class="r">VISTO DO NOVO PRESIDENTE E/OU REELEITO</span></div>' +
        '<div><span class="v">' + E(dataBR(e.election_date) || '___/___/_____') + '</span><span class="r">DATA DA ELEIÇÃO</span></div></div>';
      h += '<footer>PREENCHER À MÁQUINA OU EM LETRA DE FORMA, EM DUAS VIAS. A 1ª VIA DEVE SER ENVIADA À SEDE INTERNACIONAL E A 2ª VIA ARQUIVADA NO CAPÍTULO.' +
        '<b>' + (n === 1 ? '1ª VIA — SEDE INTERNACIONAL' : '2ª VIA — ARQUIVO DO CAPÍTULO') + '</b>' +
        (e.status === 'aprovada' ? '<i>Aprovada pelo diretor regional na plataforma ADHONEP-SC em ' + E(dataBR(e.decided_at)) + ' (ata nº ' + e.id + ').</i>' : '<i>Rascunho / aguardando aprovação na plataforma ADHONEP-SC.</i>') + '</footer></section>';
      return h;
    };
    var css = '@page{size:A4;margin:9mm}*{box-sizing:border-box}body{margin:0;font:8.4px/1.25 Arial,Helvetica,sans-serif;color:#111}' +
      '.via{page-break-after:always;break-after:page}.via:last-child{page-break-after:auto}' +
      'header{display:flex;align-items:center;gap:10px;margin-bottom:4px}header img{height:30px}header h1{font-size:16px;margin:0;flex:1;letter-spacing:.02em}header .n{font-size:10px;border-bottom:1px solid #000;min-width:70px}' +
      'h2{font-size:11px;margin:5px 0 2px}.g{display:flex;gap:8px;margin:1px 0}.l{flex:1;display:flex;gap:4px;border-bottom:1px solid #666;min-height:13px;align-items:flex-end}' +
      '.l.w2{flex:2}.l.w3{flex:3}.l.w4{flex:4}.r{font-size:7px;color:#333;white-space:nowrap}.v{font-size:9px;font-weight:bold;flex:1;overflow:hidden;white-space:nowrap}' +
      '.cargo{margin:3px 0 4px}.bar{display:flex;gap:10px;background:#d9d9d9;border:1px solid #555;padding:2px 5px;font-size:7.6px;font-weight:bold}.bar .re{margin-left:auto}' +
      '.cx{display:inline-block;width:9px;height:9px;border:1px solid #000;text-align:center;line-height:8px;font-size:8px;background:#fff;vertical-align:-1px}' +
      '.rd{border:1px solid #555;padding:2px 4px;margin-top:4px}.ass{display:flex;gap:10px;margin-top:14px}.ass div{flex:1;display:flex;flex-direction:column}' +
      '.ass .v{border-bottom:1px solid #000;min-height:14px;font-size:9px;font-weight:bold}.ass .r{font-size:7px;margin-top:2px}' +
      'footer{margin-top:8px;font-size:7.4px;font-weight:bold;display:flex;flex-direction:column;gap:2px}footer b{font-size:9px}footer i{font-weight:normal}';
    return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Formulário de Eleição de Diretoria</title><style>' + css + '</style></head><body>' + via(1) + via(2) + '</body></html>';
  }
  async function imprimir(id) {
    try {
      var e = lista.filter(function (x) { return String(x.id) === String(id); })[0] || atual; if (!e) return;
      var r = await adhFetch('/rest/v1/adh_election_members?select=*&election_id=eq.' + Number(e.id) + '&limit=20'), ms = {};
      (Array.isArray(r) ? r : []).forEach(function (m) { ms[m.cargo] = m; });
      var f = $('elPrintFrame');
      if (!f) { f = document.createElement('iframe'); f.id = 'elPrintFrame'; f.setAttribute('aria-hidden', 'true'); f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'; document.body.appendChild(f); }
      var d = f.contentWindow.document; d.open(); d.write(htmlImpressao(e, ms)); d.close();
      window.adhElUltimaImpressao = d.documentElement.outerHTML;   // usado pelos testes de tela
      var img = d.querySelector('img'), vai = function () { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (x) { } };
      if (img && !img.complete) { img.onload = vai; img.onerror = vai; } else setTimeout(vai, 50);
    } catch (x) { aviso(msgErro(x)); }
  }

  /* ---- ligações ---- */
  window.adhElLoad = async function () {
    if (typeof adhSession === 'undefined' || !adhSession) return;
    var box = $('elBox'); if (box && !atual) box.innerHTML = '<div class="panel"><p class="empty">Carregando atas…</p></div>';
    try { await carregar(); } catch (e) { if (box) box.innerHTML = '<div class="notice">Não foi possível carregar as atas: ' + E(msgErro(e)) + '</div>'; return; }
    atual = null; renderLista();
  };
  window.adhElNew = function () {
    var cs = caps.filter(podePreencherCap); if (!cs.length) { aviso('Você não tem capítulo para preencher ata.'); return; }
    atual = { id: null, chapter_id: cs[0].id, board: boardsPermitidos()[0], status: 'rascunho', ch_uf: 'SC' }; membros = {}; renderEditor();
  };
  document.addEventListener('click', async function (ev) {
    var t = ev.target.closest && ev.target.closest('button'); if (!t || !$('elBox') || !$('elBox').contains(t)) return;
    if (t.dataset.elAbrir) { atual = lista.filter(function (x) { return String(x.id) === t.dataset.elAbrir; })[0]; if (!atual) return; try { await carregarMembros(atual.id); } catch (e) { membros = {}; } renderEditor(); return; }
    if (t.dataset.elImprimir) { imprimir(t.dataset.elImprimir); return; }
    if (t.id === 'elVoltar') { atual = null; renderLista(); return; }
    if (t.id === 'elSalvar') { acao(salvar, 'Rascunho salvo.'); return; }
    if (t.id === 'elEnviar') {
      acao(async function () { var l = await salvar(); await adhFetch('/rest/v1/rpc/adh_election_submit', { method: 'POST', body: JSON.stringify({ p_id: l.id }) }); },
        'Ata enviada ao diretor regional.'); return;
    }
    if (t.id === 'elDescartar') {
      if (!confirm('Descartar este rascunho? Ele será apagado.')) return;
      try { await adhFetch('/rest/v1/adh_elections?id=eq.' + Number(atual.id), { method: 'DELETE' }); aviso('Rascunho descartado.'); window.adhElLoad(); } catch (e) { aviso(msgErro(e)); }
      return;
    }
    if (t.id === 'elAprovar' || t.id === 'elDevolver') {
      var ok = t.id === 'elAprovar', nota = val('elNota');
      if (!ok && !nota) { aviso('Escreva o que precisa ser corrigido.'); return; }
      if (ok && !confirm('Aprovar a ata? A nova diretoria passa a valer agora.')) return;
      acao(function () { return adhFetch('/rest/v1/rpc/adh_election_decide', { method: 'POST', body: JSON.stringify({ p_id: atual.id, p_approve: ok, p_notes: nota || null }) }); },
        ok ? 'Ata aprovada. A nova diretoria já está valendo.' : 'Ata devolvida ao capítulo para correção.');
      return;
    }
    if (t.id === 'elImprimir') { imprimir(atual.id); }
  });
  /* avisa o diretor regional de atas pendentes logo ao entrar (contador no menu) */
  var _ap = typeof adhApplyProfile === 'function' ? adhApplyProfile : null;
  if (_ap) adhApplyProfile = function (p) { var r = _ap.apply(this, arguments); setTimeout(function () { if (['state_admin', 'state_director', 'regional_director'].indexOf(papel()) >= 0) carregar().catch(function () { }); }, 1500); return r; };
  window.adhElTeste = { htmlImpressao: htmlImpressao, label: function (k, b) { return TELA[k][idx(b)]; } };
})();
