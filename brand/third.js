function crashLab(archive) {
  const controls = document.querySelectorAll('[data-stop]')
  const play = $('thirdPlay')
  const names = { A:'Purchase ID', B:'Job ID', R:'Both IDs' }
  const states = { received:'Before link', issued:'After link', acked:'After ack' }
  let boundary = 'received'
  let current
  let timer
  const total = list => list.filter(r => !r.ok).length
  $('omegaLabel').textContent = 'OMEGA  /  ' + (archive.force.length + archive.guard.length) + ' TRIALS'
  function process(label, key, detail, dead) {
    return '<div class="process ' + (dead ? 'dead' : '') + '"><strong>' + esc(key) +
      '</strong><div><b>' + esc(label) + '</b><small>' + esc(detail) + '</small></div></div>'
  }
  function stub(t, i, all) {
    const seen = all.slice(0,i).some(s => s.purchase === t.purchase)
    return '<span class="' + (seen ? 'duplicate' : '') + '"><small>TICKET #' + esc(t.serial) +
      '</small><b>' + esc(t.purchase) + '</b><i></i></span>'
  }
  function arm(r, list, title) {
    const label = r.ok ? 'PASS' : 'DUPLICATE'
    const decision = r.guarded && r.before.action === 'DRAIN' ? 'Finish pending jobs first' : 'Switch immediately'
    return '<article class="arm"><div class="armtitle"><h3>' + title + '</h3><span class="tag ' +
      (r.ok ? '' : 'bad') + '">' + label + '</span></div><div class="stubs">' +
      r.issued.map(stub).join('') + '</div><p>' + decision + ' · ' + r.count +
      ' expected, ' + r.issued.length + ' issued</p><p>All scenarios &nbsp; ' +
      (list.length-total(list)) + ' / ' + list.length + ' passed</p></article>'
  }
  function trace(row) {
    const title = row.guarded ? 'GUARDED' : 'FORCED'
    const details = row.attempts.map(a =>
      a.at.slice(11,23) + '  PID ' + a.pid + '  ' + a.role.padEnd(9) + '  ' + (a.exit || 'OK'))
    return '<pre>' + esc(title + '  /  ' + row.id + '  /  UTC\n' + details.join('\n')) + '</pre>'
  }
  function stop() {
    clearTimeout(timer)
    for (const a of $('third').getAnimations({subtree:true})) a.cancel()
    play.disabled = false
    play.textContent = '▶  Replay both'
  }
  function show() {
    stop()
    const forced = archive.force.find(r => r.from === $('thirdDirection').value &&
      r.count === Number($('thirdCount').value) && r.boundary === boundary)
    const safe = archive.guard.find(r => r.id === forced.id)
    current = {forced, safe}
    for (const b of controls) b.setAttribute('aria-pressed', String(b.dataset.stop===boundary))
    $('relay').innerHTML = [
      process(names[forced.from],forced.from,'Ticket saved · SIGKILL',true),
      process(names.R,'R',states[boundary]+' · SIGKILL',true),
      process(names[forced.to],forced.to, safe.before.pending+' pending at handoff',false)
    ].join('<i aria-hidden="true"></i>')
    $('comparison').innerHTML = arm(forced,archive.force,'Force the switch') +
      arm(safe,archive.guard,'Check the queue')
    $('thirdLog').innerHTML = trace(forced)+trace(safe)
    const reason = {
      received: 'The new ID has no link yet. Let the two-ID worker finish the queue before switching.',
      issued: 'Both IDs already resolve to the same serial. The next worker can acknowledge the job safely.',
      acked: 'The ticket was acknowledged. Only unissued jobs, if any, need processing.'
    }
    $('thirdNote').textContent = reason[boundary]
  }
  for (const b of controls) b.onclick = () => {boundary=b.dataset.stop; show()}
  $('thirdCount').onchange = show
  $('thirdDirection').onchange = show
  $('thirdExport').onclick = () => {
    const file = document.createElement('a')
    const data = {source:archive.source, session:archive.session, checkpoints:archive.checkpoints, ...current}
    file.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
    file.download = current.safe.id+'-comparison.json'
    file.click()
    setTimeout(() => URL.revokeObjectURL(file.href),1000)
  }
  play.onclick = () => {
    stop()
    play.disabled = true
    play.textContent = 'Replaying…'
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
    const frames = reduced ? [{opacity:.35},{opacity:1}] : [
      {opacity:.09,transform:'translateY(9px)'},{opacity:1,transform:'translateY(0)'}]
    const nodes = $('third').querySelectorAll('.process,.arm')
    const beat = reduced ? 60 : 490
    nodes.forEach((el,i) => el.animate(frames,{duration:beat,delay:i*beat,fill:'both',easing:'ease-out'}))
    timer = setTimeout(stop,beat*nodes.length+100)
  }
  show()
}
crashLab(d.retirement)
