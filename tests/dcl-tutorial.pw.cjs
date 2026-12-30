// Real editor practice: run with playwright-cli run-code --filename=tests/dcl-tutorial.pw.cjs
async page => {
  await page.reload()
  await page.setViewportSize({ width: 1366, height: 768 })
  const errors = [], onError = error => errors.push(error.message); page.on('pageerror', onError)
  await page.getByRole('button', { name: 'Cuerpos libres', exact: true }).click()
  const root = page.locator('.dcl-page'), canvas = root.locator('.dcl-canvas'), coach = root.getByRole('complementary', { name: 'Guía paso a paso', exact: true }), checks = []
  const check = (value, message) => { if (!value) throw new Error(message); checks.push(message) }
  const click = name => root.getByRole('button', { name, exact: true }).click()
  const field = async (name, value) => { const f = root.getByRole('textbox', { name, exact: true }); await f.fill(String(value)); await f.press('Enter') }
  const next = async () => { const title = await coach.locator('h2').textContent(); try { await coach.locator('nav button.dcl-primary').click({ timeout: 5000 }) } catch { throw new Error(`Guide task did not pass: ${title}`) }; checks.push(`completed: ${title}`) }
  const locate = () => coach.getByRole('button', { name: 'Mostrar dónde', exact: true }).click()
  const lesson = async name => { if (!(await root.locator('dialog[open]').count())) await click('Cómo usar'); await root.locator('.dcl-guide-catalog').getByRole('button', { name: new RegExp('^' + name) }).click() }
  const moreLessons = () => coach.getByRole('button', { name: 'Más lecciones', exact: true }).click()
  const p = id => canvas.locator(`[data-object-id="${id}"]`).first().evaluate(g => {
    const transform = g.querySelector('g[transform]'), circle = g.querySelector('circle')
    return transform ? { ...new DOMPoint(0, 0).matrixTransform(transform.getScreenCTM()).toJSON() } : { ...new DOMPoint(+circle.getAttribute('cx'), +circle.getAttribute('cy')).matrixTransform(circle.getScreenCTM()).toJSON() }
  })
  const hit = async id => { const a = await p(id); await page.mouse.click(a.x, a.y) }
  const drag = async (from, to) => { await page.mouse.move(from.x, from.y); await page.mouse.down(); await page.mouse.move(to.x, to.y, { steps: 12 }); await page.mouse.up() }
  const handleDrag = async (selector, dx, dy) => { const box = await canvas.locator(selector).first().boundingBox(); const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 }; await drag(from, { x: from.x + dx, y: from.y + dy }) }
  const svgClick = async (x, y) => { const a = await canvas.evaluate((svg, a) => new DOMPoint(a.x, a.y).matrixTransform(svg.getScreenCTM()).toJSON(), { x, y }); await page.mouse.click(a.x, a.y) }
  const sceneReading = () => root.evaluate(el => ({ name: el.querySelector('[aria-label="Nombre del ejercicio"]').value, time: el.querySelector('[aria-label="Tiempo simulado"]').textContent, forces: [...el.querySelectorAll('[data-force-id]')].map(f => [f.getAttribute('data-force-id'), f.getAttribute('data-fx'), f.getAttribute('data-fy')]), bodies: [...el.querySelectorAll('[data-object-id] > g[transform]')].map(g => g.getAttribute('transform')) }))
  // An unsaved, advanced scene must survive guided practice, including its simulation time.
  await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: /^Máquina de Atwood/ }).click(); await field('Nombre del ejercicio', 'Ejercicio de papá sin guardar'); await click('Paso')
  const before = await sceneReading()
  await lesson('Crear mi primer ejercicio')
  check(await coach.locator('nav button.dcl-primary').isDisabled(), 'a task cannot pass before the real action')
  await locate(); await click('Suelo horizontal'); await next()
  await click('Cuerpos'); await click('Bloque'); await next()
  await field('Masa kg', 8); await next()
  await click('Fuerza activa'); const first = await canvas.locator('[aria-label="A, 8 kilogramos"]').getAttribute('data-object-id'); await hit(first); await next()
  await click('Reproducir'); await page.waitForTimeout(180); await click('Pausar'); await next(); await click('Reiniciar'); await next()
  check((await coach.textContent()).includes('Lo hiciste en el editor'), 'first lesson validates every action')
  await coach.getByRole('button', { name: 'Volver a mi ejercicio', exact: true }).click()
  check(JSON.stringify(await sceneReading()) === JSON.stringify(before), 'exit restores the unsaved exercise, forces, positions and simulation time')
  check(await root.getByRole('button', { name: 'Cómo usar', exact: true }).evaluate(el => el === document.activeElement), 'focus returns to the visible help button')
  await lesson('Fuerzas y fricción')
  await field('Magnitud F N', 12); await next(); await field('Magnitud F N', 5); await next(); await field('Dirección F °', 30); await next()
  await handleDrag('[data-handle^="force:"]', 35, -20); await next(); await field('Fricción estática μs', 0.6); await next()
  await root.getByRole('tab', { name: 'Fuerzas', exact: true }).click(); await next(); await moreLessons()
  await lesson('Plano inclinado, DCL y ecuaciones')
  await field('Inclinación °', 35); await next(); await field('Masa kg', 8); await next(); await root.getByRole('tab', { name: 'DCL', exact: true }).click(); await next()
  await click('Visualización'); await root.getByRole('checkbox', { name: 'Componentes', exact: true }).check(); await next()
  await click('Visualización'); await root.getByRole('combobox', { name: 'Ejes', exact: true }).selectOption('world'); await next(); await root.getByRole('tab', { name: 'Ecuaciones', exact: true }).click(); await next(); await moreLessons()
  await lesson('Conectar una cuerda con polea fija')
  await click('Cuerda'); await next(); await hit('b1'); await next(); await hit('pulley'); await next(); await hit('b2'); await next()
  check(Math.abs(Number(await canvas.locator('[data-force-id="b1:T"]').getAttribute('data-fy')) - 23.544) < 1e-6, 'guided Atwood uses the real coupled tension')
  await locate(); await root.getByRole('tab', { name: 'Fuerzas', exact: true }).click(); await next(); await click('Reproducir'); await page.waitForTimeout(120); await click('Pausar'); await next(); await moreLessons()
  await lesson('Poleas móviles y polipastos')
  await locate(); await root.getByRole('combobox', { name: 'Carga en el eje', exact: true }).selectOption({ label: 'Carga' }); await next()
  await click('Cuerda'); await hit('anchor'); await next(); await hit('mobile'); await next(); await hit('handle'); await next()
  const h = await p('handle'), up = await canvas.evaluate((svg, a) => { const b = new DOMPoint(a.x, a.y).matrixTransform(svg.getScreenCTM().inverse()); return new DOMPoint(b.x, b.y - 90).matrixTransform(svg.getScreenCTM()).toJSON() }, h)
  await drag(h, up); await next(); await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: /^Polipasto 4:1/ }).click(); await next(); await moreLessons()
  await lesson('Mover, transformar y corregir')
  const from = await p('b1'); await drag(from, { x: from.x + 50, y: from.y }); await next(); await handleDrag('[data-handle="body-size"]', 25, 15); await next()
  await page.keyboard.press('Control+d'); await next(); await page.keyboard.press('Control+z'); await next(); await page.keyboard.press('Control+Shift+z'); await next(); await page.keyboard.press('Delete'); await next(); await moreLessons()
  await lesson('Cámara, capas y anotaciones')
  await click('Visualización'); await root.getByRole('checkbox', { name: 'Cuadrícula', exact: true }).uncheck(); await next(); await click('Ampliar zoom'); await next()
  await click('Desplazar lienzo'); const box = await canvas.boundingBox(); await drag({ x: box.x + 60, y: box.y + 60 }, { x: box.x + 110, y: box.y + 90 }); await next()
  await click('Medición y anotación'); await click('Vector docente'); await svgClick(150, 230); await svgClick(260, 180); await next()
  await click('Medición y anotación'); await click('Anotación'); await svgClick(100, 180); await next()
  await click('Medición y anotación'); await click('Medir 3 puntos'); await svgClick(100, 300); await svgClick(180, 300); await svgClick(100, 220); await next(); await moreLessons()
  await lesson('Presentar una clase paso a paso')
  await click('Más herramientas'); await click('Modo docente'); await next()
  for (let i = 0; i < 5; i++) { await click('Revelar siguiente'); await next() }
  await moreLessons(); await lesson('Guardar, recuperar y exportar')
  await field('Nombre del ejercicio', 'Tutorial guardado QA'); await next(); await click('Guardar'); await next(); await click('Nuevo'); await click('Abrir')
  const saved = root.getByRole('combobox', { name: 'Ejercicios guardados', exact: true }), opt = saved.locator('option').filter({ hasText: /^Tutorial guardado QA$/ }).last(); await saved.selectOption(await opt.getAttribute('value')); await click('Abrir guardado'); await next()
  await locate(); const [png] = await Promise.all([page.waitForEvent('download'), click('Descargar')]); await png.saveAs('output/playwright/tutorial-image.png'); await next()
  await locate(); const [json] = await Promise.all([page.waitForEvent('download'), click('Descargar')]); await json.saveAs('output/playwright/tutorial-scene.json'); await next()
  await locate(); await root.locator('input[type=file]').setInputFiles('output/playwright/tutorial-scene.json'); await next()
  // Replace only the external print dialog; keep the actual app's click and CSS path.
  await page.evaluate(() => { window.print = () => {} }); await locate(); await click('Imprimir'); await next()
  const completed = await page.evaluate(() => JSON.parse(localStorage.getItem('physics-simulator:dcl:tutorial:v1')))
  check(completed.length === 9, 'all nine lessons remember real completions')
  await coach.getByRole('button', { name: 'Conservar este ejercicio', exact: true }).click()
  check(await root.getByRole('textbox', { name: 'Nombre del ejercicio', exact: true }).inputValue() === 'Tutorial guardado QA', 'keep preserves the practice in the editor')
  await click('Deshacer'); check(await root.getByRole('textbox', { name: 'Nombre del ejercicio', exact: true }).inputValue() === before.name, 'the original exercise remains available through undo after keep')
  // Escape, skipping and reflow are independent of a completed lesson.
  await lesson('Crear mi primer ejercicio'); await coach.getByRole('button', { name: 'Saltar este paso', exact: true }).click(); await coach.getByRole('button', { name: 'Anterior', exact: true }).click()
  check((await coach.textContent()).includes('Añade un suelo'), 'skip and previous remain usable')
  await coach.getByRole('button', { name: 'Replegar instrucciones', exact: true }).click(); check(await coach.getByRole('button', { name: 'Mostrar instrucciones', exact: true }).isVisible(), 'guide can be folded to free workspace')
  await coach.getByRole('button', { name: 'Mostrar instrucciones', exact: true }).click()
  await page.keyboard.press('Escape'); check(await coach.count() === 0, 'Escape leaves practice and restores the exercise')
  for (const width of [1280, 1366, 1920, 390, 320]) {
    await page.setViewportSize({ width, height: width <= 390 ? 844 : 768 })
    check(await root.getByRole('button', { name: 'Cómo usar', exact: true }).isVisible(), `visible help button at ${width}`)
    await click('Cómo usar'); check(await root.locator('dialog[open]').evaluate(el => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight }), `catalog inside viewport at ${width}`)
    await root.locator('.dcl-guide-first').click()
    check(await page.evaluate(() => document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth), `practice without document overflow at ${width}`)
    await coach.getByRole('button', { name: 'Salir del tutorial', exact: true }).click()
  }
  await lesson('Fuerzas y fricción'); await locate(); await field('Magnitud F N', 12); await next()
  check((await coach.textContent()).includes('Vuelve al equilibrio'), 'mobile inspector and guide remain independently clickable')
  await coach.getByRole('button', { name: 'Salir del tutorial', exact: true }).click()
  await page.setViewportSize({ width: 1366, height: 768 }); await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: /^Plano inclinado/ }).click(); await click('Más herramientas'); await click('Modo docente')
  for (let i = 0; i < 4; i++) await click('Revelar siguiente')
  await lesson('Crear mi primer ejercicio'); await page.keyboard.press('Escape')
  check(await root.getByRole('combobox', { name: 'Etapa docente', exact: true }).inputValue() === '4' && await root.locator('.dcl-math').count() === 1, 'exit restores the original teacher stage and analysis panel')
  await click('Volver al editor')
  await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: /^Máquina de Atwood/ }).click(); await lesson('Poleas móviles y polipastos')
  for (let i = 0; i < 5; i++) await coach.getByRole('button', { name: 'Saltar este paso', exact: true }).click()
  await click('Abrir'); await root.locator('.dcl-presets button').filter({ hasText: /^Polipasto 4:1/ }).click(); await coach.getByRole('button', { name: 'Salir del tutorial', exact: true }).click()
  await click('Más herramientas'); await click('Restablecer plantilla'); check(await root.getByRole('textbox', { name: 'Nombre del ejercicio', exact: true }).inputValue() === 'Máquina de Atwood', 'leaving practice also restores the original template selection')
  check(errors.length === 0, `no page errors: ${errors.join('; ')}`); page.off('pageerror', onError)
  return { passed: checks.length, checks }
}
