const stages = [
  [
    '01',
    'A second ticket',
    '101-AB-issued-1',
    'The first worker saved a ticket, then died before it marked the job done. The next worker looked up the queue ID instead of the purchase ID. It issued another ticket.',
  ],
  [
    '02',
    'My first fix failed rollback',
    '101-BP-issued-1',
    'I switched back to purchase IDs. That protected old orders, but the first fix couldn’t find a ticket the new worker had already saved under its queue ID.',
  ],
  [
    '03',
    'Two keys, one ticket',
    '101-BR-issued-1',
    'Tirion proposed keeping both IDs. The revised worker found the existing ticket and kept its serial number. Both IDs now point to the same ticket.',
  ],
  [
    '04',
    'Same fan, two real orders',
    '101-RR-issued-2',
    'A fan can buy twice. If I removed duplicates by fan, I’d lose a sale. This check kept a separate ticket for each purchase.',
  ],
]
function stage(index) {
  const [, title, id, body] = stages[index]
  const r = rows.find((row) => row.id === id)
  for (const b of $('choose').children)
    b.setAttribute('aria-pressed', String(Number(b.dataset.index) === index))
  $('proof').innerHTML =
    '<div class="row spread"><span class="label">' +
    esc(r.id) +
    '</span><span class="tag ' +
    flag(r.ok) +
    '">' +
    (r.ok ? 'PASS' : 'FAIL') +
    '</span></div><h3>' +
    esc(title) +
    '</h3><p>' +
    esc(body) +
    '</p><div class="record">' +
    r.after
      .map(
        (t) =>
          '<div><span>' +
          esc(t.purchase) +
          '</span><strong>Ticket #' +
          esc(t.serial) +
          '</strong></div>',
      )
      .join('') +
    '</div><a href="#lab" id="inspect">Inspect this experiment →</a>'
  $('inspect').onclick = () => select(r)
}
stages.forEach(([num, title], i) => {
  const b = document.createElement('button')
  b.dataset.index = i
  b.innerHTML = '<span>' + num + '</span>' + esc(title) + '<i>→</i>'
  b.onclick = () => stage(i)
  $('choose').append(b)
})
stage(0)
$('copySetup').onclick = () =>
  copyText($('install').textContent, $('copySetup'))
