// Pointer handles, keyboard, exports and regressions in the compact workspace.
async page => {
  const root = page.locator('.dcl-page'), canvas = root.locator('.dcl-canvas'), checks = []
  const check = (ok, message) => { if (!ok) throw new Error(message); checks.push(message) }
  if (!(await root.isVisible())) await page.getByRole('button', { name: 'Cuerpos libres', exact: true }).click()
  if (await root.getByRole('button', { name: 'Volver al editor', exact: true }).count()) await root.getByRole('button', { name: 'Volver al editor', exact: true }).click()
  await page.setViewportSize({ width: 1366, height: 768 })
  const click = name => root.getByRole('button', { name, exact: true }).click()
  const field = async (name, value) => { const el = root.getByRole('textbox', { name, exact: true }); await el.fill(String(value)); await el.press('Enter') }
  const preset = async name => { await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: new RegExp('^' + name) }).click() }
  const select = async id => { await click('Más herramientas'); await root.getByRole('combobox', { name: 'Seleccionar objeto', exact: true }).selectOption(id) }
  const svgPoint = (x, y) => canvas.evaluate((svg, p) => { const q = new DOMPoint(p.x, p.y).matrixTransform(svg.getScreenCTM()); return { x: q.x, y: q.y } }, { x, y })
  const dragHandle = async (handle, end) => { const box = await handle.boundingBox(); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.down(); await page.mouse.move(end.x, end.y, { steps: 10 }); await page.mouse.up() }
  await click('Nuevo')
  await preset('Plano inclinado'); await select('surface')
  const end = await canvas.evaluate(svg => { const line = svg.querySelector('[data-object-id=surface] line'), x = Number(line.getAttribute('x1')), y = Number(line.getAttribute('y1')), r = Math.hypot(Number(line.getAttribute('x2')) - x, Number(line.getAttribute('y2')) - y); const p = new DOMPoint(x + r * Math.cos(35 * Math.PI / 180), y - r * Math.sin(35 * Math.PI / 180)).matrixTransform(svg.getScreenCTM()); return { x: p.x, y: p.y } })
  await dragHandle(canvas.locator('[data-handle=surface]'), end)
  check(await root.getByRole('textbox', { name: 'Inclinación °', exact: true }).inputValue() === '35', 'plane handle sets a snapped geometric angle')
  await select('b1'); await root.locator('.dcl-advanced summary').click()
  check(await root.getByRole('textbox', { name: 'Orientación °', exact: true }).inputValue() === '35', 'the contact body rotates with its plane')
  await click('Visualización'); await root.getByRole('combobox', { name: 'Ejes', exact: true }).selectOption('world'); await click('Cerrar menú'); await root.getByRole('tab', { name: 'Ecuaciones', exact: true }).click()
  check((await root.locator('.dcl-math').textContent()).includes('Pₓ = 0, Pᵧ = −mg'), 'world-axis equations use world projections')
  await click('Visualización'); await root.getByRole('combobox', { name: 'Ejes', exact: true }).selectOption('local'); await click('Cerrar menú'); await root.getByRole('tab', { name: 'Propiedades', exact: true }).click()
  await root.getByRole('combobox', { name: 'Contacto', exact: true }).selectOption('')
  const rotate = canvas.locator('[data-handle=body-angle]'), start = await rotate.boundingBox()
  const center = await canvas.locator('[data-object-id=b1] > g').first().evaluate(el => { const p = new DOMPoint(0, 0).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
  const r = Math.hypot(start.x + start.width / 2 - center.x, start.y + start.height / 2 - center.y)
  await dragHandle(rotate, { x: center.x - r / Math.sqrt(2), y: center.y - r / Math.sqrt(2) }); await root.locator('.dcl-advanced summary').click()
  check(await root.getByRole('textbox', { name: 'Orientación °', exact: true }).inputValue() === '45', 'body rotation handle changes actual orientation')
  const size = canvas.locator('[data-handle=body-size]'), sb = await size.boundingBox(), width = Number(await root.getByRole('textbox', { name: 'Ancho m', exact: true }).inputValue())
  await dragHandle(size, { x: center.x + (sb.x + sb.width / 2 - center.x) * 1.3, y: center.y + (sb.y + sb.height / 2 - center.y) * 1.3 })
  check(Number(await root.getByRole('textbox', { name: 'Ancho m', exact: true }).inputValue()) > width, 'geometry handles resize a rotated body')
  await click('Añadir fuerza activa'); const tip = canvas.locator('[data-handle^="force:"]'), tb = await tip.boundingBox()
  await dragHandle(tip, { x: tb.x + tb.width / 2 + 30, y: tb.y + tb.height / 2 })
  check(Number(await root.getByRole('textbox', { name: 'Magnitud F N', exact: true }).inputValue()) > 10, 'force tip edits the physically active force')
  const count = await canvas.locator('[data-force-id]').count()
  await click('Medición y anotación'); await click('Vector docente'); for (const v of [[150, 100], [260, 75]]) { const p = await svgPoint(...v); await page.mouse.click(p.x, p.y) }
  check(await canvas.locator('[data-force-id]').count() === count, 'an explanatory vector adds no physical force')
  await click('Medición y anotación'); await click('Medir 3 puntos'); for (const v of [[50, 50], [100, 50], [50, 100]]) { const p = await svgPoint(...v); await page.mouse.click(p.x, p.y) }
  check((await root.locator('.dcl-inspector').textContent()).includes('90°'), 'angle tool measures real geometry')
  const zoom = await root.locator('.dcl-zoom').textContent(); await click('Ampliar zoom'); check(await root.locator('.dcl-zoom').textContent() !== zoom, 'zoom buttons work')
  const wheel = async dy => { const box = await canvas.boundingBox(), before = Number((await root.locator('.dcl-zoom').textContent()).replace('%', '')); await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, dy); await page.waitForTimeout(100); const after = Number((await root.locator('.dcl-zoom').textContent()).replace('%', '')); check(Math.abs(after - before * (dy < 0 ? 1.12 : 1 / 1.12)) <= 1 && await page.evaluate(() => scrollY === 0), 'wheel changes zoom once without scrolling the document') }
  await wheel(240); await wheel(-240); await root.getByRole('combobox', { name: 'Vista', exact: true }).selectOption('only'); await root.getByRole('combobox', { name: 'Vista', exact: true }).selectOption('selected'); await wheel(-240)
  await click('Cerrar panel'); await click('Desplazar lienzo'); const cb = await canvas.boundingBox(), oldX = await canvas.locator('[data-object-id=surface] line').first().getAttribute('x1')
  await page.mouse.move(cb.x + cb.width / 2, cb.y + cb.height / 2); await page.mouse.down(); await page.mouse.move(cb.x + cb.width / 2 + 80, cb.y + cb.height / 2 + 30, { steps: 8 }); await page.mouse.up()
  check(await canvas.locator('[data-object-id=surface] line').first().getAttribute('x1') !== oldX, 'pan changes camera placement')
  await preset('Máquina de Atwood'); await select('rope'); await root.locator('.dcl-inspector').getByRole('button', { name: 'Eliminar', exact: true }).click()
  await click('Cuerda'); for (const name of ['Conectar m₁', 'Conectar Polea fija', 'Conectar m₂']) { await root.getByRole('button', { name, exact: true }).focus(); await page.keyboard.press('Enter') }
  check(await canvas.locator('[data-force-id$=":T"]').count() === 2, 'keyboard connects the same ideal route')
  await click('Cuerpos'); await click('Bloque'); const replacementId = await canvas.locator('[aria-label="C, 5 kilogramos"]').getAttribute('data-object-id')
  // Reconnect an endpoint by dragging its visible handle to an existing body.
  await click('Más herramientas'); const ropeId = await root.getByRole('combobox', { name: 'Seleccionar objeto', exact: true }).locator('option').filter({ hasText: /^Cuerda ideal$/ }).getAttribute('value'); await root.getByRole('combobox', { name: 'Seleccionar objeto', exact: true }).selectOption(ropeId)
  const target = await canvas.locator(`[data-object-id="${replacementId}"] > g`).first().evaluate(el => { const p = new DOMPoint(0, 0).matrixTransform(el.getScreenCTM()); return { x: p.x, y: p.y } })
  await dragHandle(canvas.locator('[data-handle="rope-end:0"]'), target)
  check(await canvas.locator('[data-force-id="b1:T"]').count() === 0 && await canvas.locator(`[data-force-id="${replacementId}:T"]`).count() === 1 && await canvas.locator('[data-force-id$=":T"]').count() === 2 && await canvas.locator('[aria-label="Cuerda ideal"]').count() === 1, 'endpoint drag reconnects without losing or duplicating the rope')
  await select('pulley'); const pulley = canvas.locator('[data-object-id=pulley] circle').first(), pb = await pulley.boundingBox(), oldPath = await canvas.locator('[aria-label="Cuerda ideal"] path').first().getAttribute('d')
  await dragHandle(pulley, { x: pb.x + pb.width / 2 + 35, y: pb.y + pb.height / 2 - 25 })
  check(await canvas.locator('[aria-label="Cuerda ideal"] path').first().getAttribute('d') !== oldPath, 'moving a guide recalculates the tangent path')
  await click('Deshacer'); check(await canvas.locator('[aria-label="Cuerda ideal"] path').first().getAttribute('d') === oldPath, 'undo restores guide geometry and links'); await click('Rehacer')
  const pin = root.getByRole('button', { name: 'Mantener panel abierto', exact: true }); if (await pin.getAttribute('aria-pressed') !== 'true') await pin.click()
  await root.getByRole('textbox', { name: 'Nombre', exact: true }).focus(); await page.keyboard.press('Escape')
  check(await root.getByRole('complementary', { name: 'Panel contextual', exact: true }).count() === 0, 'Escape closes a pinned contextual panel from an input')
  await preset('Umbral de fricción'); await field('Magnitud F N', 5)
  check(Math.abs(Number(await canvas.locator('[data-force-id="b1:f"]').getAttribute('data-fx')) + 5) < 1e-7, 'static friction supplies the necessary 5 N')
  await field('Magnitud F N', 12); check(Math.abs(Number(await canvas.locator('[data-force-id="b1:f"]').getAttribute('data-fx')) + 5.886) < 1e-7, 'crossing the threshold gives kinetic friction')
  await preset('Plano y masa colgante'); await click('Paso'); await click('Reiniciar'); await field('Inclinación °', 40); await click('Paso')
  check((await root.getByRole('status', { name: 'Tiempo simulado', exact: true }).textContent()).includes('0.10'), 'the incline + hanging mass regression simulates after editing the angle')
  await click('Analizar DCL'); await click('Exportar'); await root.getByRole('combobox', { name: 'Formato de exportación', exact: true }).selectOption('dcl-png')
  const [png] = await Promise.all([page.waitForEvent('download'), click('Descargar')]); await png.saveAs('output/playwright/dcl-workspace-export.png'); check(png.suggestedFilename().endsWith('.png'), 'PNG export downloads')
  await root.getByRole('combobox', { name: 'Formato de exportación', exact: true }).selectOption('json'); const [json] = await Promise.all([page.waitForEvent('download'), click('Descargar')]); await json.saveAs('output/playwright/dcl-workspace-roundtrip.json')
  await click('Cerrar menú'); await click('Nuevo'); await root.locator('input[type=file]').setInputFiles('output/playwright/dcl-workspace-roundtrip.json')
  await canvas.locator('[data-force-id$=":T"]').first().waitFor()
  check(await canvas.locator('[data-force-id$=":T"]').count() === 2, 'JSON import restores the connected solution')
  await page.getByRole('button', { name: 'Plinko', exact: true }).click(); check(await page.evaluate(() => document.documentElement.scrollHeight > innerHeight), 'other simulators retain normal page scrolling'); await page.getByRole('button', { name: 'Cuerpos libres', exact: true }).click()
  return { passed: checks.length, checks }
}
