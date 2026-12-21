export type PlanStep = { title: string; action: string; outcome: string };
export function createStarterPlan(): PlanStep[] {
 return [
  {title:'Validate the customer problem',action:'Speak with a small group of people who match the intended audience. Ask how they handle the problem today.',outcome:'Evidence that the problem is real and important.'},
  {title:'Research existing alternatives',action:'List direct competitors and the ways customers currently solve this problem. Compare strengths, gaps and pricing.',outcome:'A clear view of the market and your possible difference.'},
  {title:'Define the first simple offer',action:'Describe one focused product or service, who it is for, what it includes and how it could be priced.',outcome:'A simple offer that is easy to explain and test.'},
  {title:'Test interest before investing',action:'Show the offer to potential customers and ask for specific feedback or a meaningful expression of interest.',outcome:'Early demand signals without committing major resources.'},
  {title:'Run a small pilot',action:'Deliver the simplest safe version to a limited group. Record time, costs, feedback and problems.',outcome:'Practical evidence about delivery and customer experience.'},
  {title:'Review and decide the next move',action:'Compare results with your original assumptions. Improve the offer, run another test or pause the idea.',outcome:'A decision based on evidence rather than guesses.'}
 ];
}