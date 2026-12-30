# Physics Simulator

An interactive, browser-based lab for exploring probability, mechanics, gravitation and complex systems. Built with React, TypeScript and Vite; the simulation logic runs locally, and selected computationally intensive models use Web Workers. No API keys, cloud account or external backend are required.

The current interface and detailed mechanics guides are in Spanish. This repository focuses on numerical models and interactive learning, not production deployment infrastructure.

## Simulations

| Lab | Highlights |
| --- | --- |
| Plinko | Interactive probability experiment with adjustable parameters and drop animation. |
| Abelian sandpile | Configurable grid, toppling dynamics and worker-based computation. |
| Newton's cannon | Educational visualization of how changing speed alters a body's orbit in an idealized gravitational model. |
| N-body gravity | Model 1–12 bodies, configure masses and initial conditions, view vectors/equipotentials and track invariants. Export a system as JSON or current state as CSV (SI units). |
| Free-body diagrams | Draw blocks, surfaces, fixed/movable pulleys, ropes and forces; solve Newtonian dynamics and display isolated diagrams, equations and diagnostics. Includes exercises and guided editor lessons. |

## Quick start

Requirements: Node.js 22.18+ (or Node.js 24 LTS) and npm.

```sh
npm ci
npm run dev
```

Open the local URL printed by Vite. Select a lab from the navigation. All simulations run in the browser; local saves and exports remain under the user's control.

## Testing and building

```sh
npm run lint
npm test
npm run build
npm run preview
```

The automated tests check unit conversions, analytic orbits, a periodic figure-eight trajectory, adaptive-tolerance convergence, conservation of invariants, collision behavior, multi-body configurations, force/contact/rope constraints, movable pulleys and tutorial state.

Optional browser acceptance scripts are included under `tests/*.pw.cjs`. See the [mechanics guide](docs/dcl.md#ejecutar-y-verificar) for the separate Playwright CLI workflow.

## Architecture

- `src/gravityPhysics.ts` — Newtonian equations and Dormand–Prince 5(4) adaptive integration.
- `src/gravity.worker.ts` — computation off the UI thread; `src/gravityRenderer.ts` renders numerical state.
- `src/dcl/` — separable scene model, geometry, force computation, contact and rope constraints, dynamics, persistence, presets and instructional state.
- `src/sandpile.worker.ts` — background abelian sandpile computation.
- `tests/` — numerical and state regression tests, plus optional browser acceptance scripts.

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
