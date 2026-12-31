BLSTests.run(DrandBLS).then(function (res) {
document.getElementById('out').textContent = res.lines.join('\n');
document.title = res.fails ? 'BLS tests FAILED' : 'BLS tests OK';
}).catch(function (e) { document.getElementById('out').textContent = 'ERROR ' + e; document.title = 'BLS tests FAILED'; });
