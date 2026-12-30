# Physics Simulator

Run five experiments in your browser, from a Plinko board to a system of twelve gravitating bodies. The React and TypeScript app runs locally with Vite. You need no API keys, cloud account or backend. The controls and detailed mechanics guides are in Spanish.

![Three equal-mass stars tracing a figure eight, with velocity vectors and the initial conditions panel visible](docs/readme/figure-eight.png)

*The three stars share one orbit. Their trails cross at the center, but the stars pass through it at different times.*

## Reproduce the orbit

1. [Start the app](#quick-start) and open **Tres cuerpos**. Keep the default **La órbita en ocho** preset.
2. Click **Simular**, wait for the trails to meet, then click **Pausar**. Raise **Ritmo** to see more simulated days per second.
3. Select **Cuerpo 1**, change **Masa** from 1 to 2 solar masses and press Enter. The clock resets to zero. Run the simulation again. Compare the new trajectory with the symmetric one above.

## Simulations

| Lab | Highlights |
| --- | --- |
| Plinko | Interactive probability experiment with adjustable parameters and drop animation. |
| Abelian sandpile | Configurable grid, toppling dynamics and worker-based computation. |
| Newton's cannon | Educational visualization of how changing speed alters a body's orbit in an idealized gravitational model. |
| N-body gravity | Model 1–12 bodies, configure masses and initial conditions, view vectors/equipotentials and track invariants. Export a system as JSON or current state as CSV (SI units). |
| Free-body diagrams | Draw blocks, surfaces, fixed/movable pulleys, ropes and forces; solve Newtonian dynamics and display isolated diagrams, equations and diagnostics. Includes exercises and guided editor lessons. |

## Quick start

Use npm with Node.js 22.18 or later in the 22.x series, or Node.js 24 and above.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Select a lab from the navigation. Saves and exports stay local.

## Testing and building

```sh
npm run lint
npm test
npm run build
npm run preview
```

[GitHub Actions](.github/workflows/ci.yml) runs lint, tests and the production build on pushes and pull requests. Changes limited to Markdown files and `docs/` skip CI. For a documentation update, preview the Markdown and check the links and images locally.

The automated tests check unit conversions, analytic orbits, a periodic figure-eight trajectory, adaptive-tolerance convergence, conservation of invariants, collision behavior, multi-body configurations, force/contact/rope constraints, movable pulleys and tutorial state.

Optional browser acceptance scripts are included under `tests/*.pw.cjs`. See the [mechanics guide](docs/dcl.md#ejecutar-y-verificar) for the separate Playwright CLI workflow.

## How the gravity lab advances time

```mermaid
sequenceDiagram
    participant UI as React controls
    participant W as Web Worker
    participant G as GravitySimulation
    UI->>W: Initialize bodies and options
    W->>G: Set initial conditions
    W-->>UI: Initial snapshot
    loop While the lab is active and running
        UI->>W: Request a time interval
        W->>G: Advance with adaptive steps
        G-->>W: Bodies, elapsed time and diagnostics
        W-->>UI: Return the snapshot
        UI->>UI: Redraw the orbit
    end
```

The [controls](src/GravitySimulator.tsx) wait for each [worker](src/gravity.worker.ts) response before requesting another interval. If the [integrator](src/gravityPhysics.ts) reaches its work limit, the clock shows the time it actually integrated. The [orbit test](tests/gravityPhysics.test.mjs) checks how closely the stars return to their starting positions after one period.

## Architecture

- [src/gravityPhysics.ts](src/gravityPhysics.ts) — Newtonian equations and Dormand–Prince 5(4) adaptive integration.
- [src/gravity.worker.ts](src/gravity.worker.ts) runs the computation off the UI thread. [src/gravityRenderer.ts](src/gravityRenderer.ts) draws the result.
- [src/dcl/](src/dcl/) — separable scene model, geometry, force computation, contact and rope constraints, dynamics, persistence, presets and instructional state.
- [src/sandpile.worker.ts](src/sandpile.worker.ts) — background abelian sandpile computation.
- [tests/](tests/) — numerical and state regression tests, plus optional browser acceptance scripts.

The N-body engine integrates planar Newtonian gravity with adjustable local error tolerance. The displayed time reflects actual integrated time. Collisions use physical radii; an optional inelastic merge conserves mass and linear momentum. There is no gravitational softening. The free-body model couples ideal rope/contact constraints and uses restricted velocity Verlet integration.

## Modeling limitations

These are educational simulations, not high-fidelity engineering or astrophysics tools.

- N-body gravity is planar and Newtonian. The black-hole model uses a simplified Schwarzschild-radius capture condition; it does **not** compute general relativity, stellar evolution, tides or gravitational radiation. Chaotic trajectories may diverge over long integrations.
- The free-body simulator uses idealized 2D bodies, contact and rope constraints. It does not integrate torque, rotational inertia, pulley inertia, elasticity, impacts or transitions to loose rope. Impossible or indeterminate configurations display diagnostics.
- Independent numerical tests substantiate specific model properties; they are not a claim of arbitrary accuracy.

## References

- A. Chenciner and R. Montgomery, [A remarkable periodic solution of the three-body problem in the case of equal masses](https://arxiv.org/abs/math/0011268).
- J. R. Dormand and P. J. Prince, [A family of embedded Runge–Kutta formulae](https://doi.org/10.1016/0771-050X(80)90013-3).
- NASA, [Anatomy of a black hole](https://science.nasa.gov/universe/black-holes/anatomy/).
- OpenStax, [University Physics, Volume 1](https://openstax.org/books/university-physics-volume-1/), force models and friction.

For detailed guides (Spanish), see the [free-body model](docs/dcl.md), [workspace](docs/dcl-workspace.md), and [guided exercises](docs/dcl-tutorial.md).

## License

[MIT](LICENSE). Dependencies are distributed under their respective licenses; see the package lockfile and installed package license files.
