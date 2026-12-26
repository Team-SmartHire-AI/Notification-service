import { layout } from '../layouts/base.layout.js';
import { interviewDataSchema } from '../../validators/email.validator.js';
export function interviewTemplate(data: unknown) {
  const { role, interviewDate } = interviewDataSchema.parse(data);
  return layout(
    `Interview scheduled for ${interviewDate}`,
    `Your interview for the ${role} position is scheduled.`,
    interviewDate,
    'Please check your calendar invitation for the time and joining details.',
  );
}
