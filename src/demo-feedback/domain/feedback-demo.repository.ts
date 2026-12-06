import type {
  FeedbackDemo,
  FeedbackDemoRegistrado,
} from './feedback-demo.entity';

/** Puerto de persistencia del feedback de los demos. */
export abstract class FeedbackDemoRepository {
  abstract guardar(feedback: FeedbackDemo): Promise<FeedbackDemoRegistrado>;
}
