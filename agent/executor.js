const { planTask } = require('./planner');
const { implementStep } = require('./implementer');
const { buildOptimizedPromptContext } = require('./prompt-context');
const { applyDiff, commitChanges } = require('../git/git-ops');
const { validateDiff } = require('../utils/safety');

/**
 * Full agent loop
 * Semi-auto: pauses after each diff for user approval (send events)
 * Auto-mode: applies all diffs automatically
 *
 * @param {object} opts
 * @param {string} opts.projectPath
 * @param {string} opts.prompt
 * @param {boolean} opts.autoMode
 * @param {function} opts.send - event emitter back to renderer
 */
async function executeAgentLoop({ projectPath, prompt, autoMode = false, send }) {
  const log = (type, data) => send(type, data);

  try {
    const optimizedContext = await buildOptimizedPromptContext(projectPath, prompt, {
      onStep: (name, status, detail) => log('step', { name, status, detail }),
    });
    log('metrics', { type: 'context', data: optimizedContext.stats });

    // Step 3: Plan
    log('step', { name: 'plan', status: 'running' });
    const planResult = await planTask(
      prompt,
      optimizedContext.codePayload,
      optimizedContext.guidancePayload,
      projectPath
    );
    const { steps } = planResult;
    if (planResult.usage) log('metrics', { type: 'claude', data: planResult.usage });
    log('plan', { steps });
    log('step', { name: 'plan', status: 'done' });

    if (!autoMode) {
      // In semi-auto mode, pause here and wait for user to confirm the plan
      // The renderer will receive 'plan' event and show it to user
      // User must send 'agent:resume' to continue (handled outside this loop)
      log('await_approval', { type: 'plan', steps });
      return { success: true, paused: true, steps };
    }

    // Step 4: Implement each step
    const diffs = [];
    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      log('step', { name: `implement_${i + 1}`, status: 'running', detail: step });

      // Re-discover for each step to get most relevant context
      const stepContext = await buildOptimizedPromptContext(projectPath, `${prompt}\n${step}`);
      log('metrics', { type: 'context', data: stepContext.stats });

      const implementResult = await implementStep(
        step,
        stepContext.codePayload,
        stepContext.guidancePayload,
        steps,
        projectPath
      );
      const { diff } = implementResult;
      if (implementResult.usage) log('metrics', { type: 'claude', data: implementResult.usage });

      // Validate diff
      const validation = validateDiff(diff);
      if (!validation.valid) {
        log('step', { name: `implement_${i + 1}`, status: 'error', detail: validation.reason });
        log('error', { step, reason: validation.reason, diff });
        continue;
      }

      diffs.push({ step, diff });
      log('diff', { step, diff, index: i });
      log('step', { name: `implement_${i + 1}`, status: 'done' });

      if (autoMode) {
        // Apply immediately
        log('step', { name: `apply_${i + 1}`, status: 'running' });
        const applyResult = await applyDiff(projectPath, diff);
        if (!applyResult.success) {
          log('step', { name: `apply_${i + 1}`, status: 'error', detail: applyResult.error });
          log('error', { step, reason: applyResult.error });
        } else {
          log('step', { name: `apply_${i + 1}`, status: 'done' });
        }
      }
    }

    if (autoMode && diffs.length > 0) {
      // Auto-commit
      log('step', { name: 'commit', status: 'running' });
      const commitMsg = `AI: ${prompt.slice(0, 72)}`;
      const commitResult = await commitChanges(projectPath, commitMsg);
      log('step', { name: 'commit', status: commitResult.success ? 'done' : 'error' });
    }

    log('complete', { diffs, autoMode });
    return { success: true, diffs };
  } catch (err) {
    log('error', { reason: err.message });
    return { success: false, error: err.message };
  }
}

module.exports = { executeAgentLoop };
