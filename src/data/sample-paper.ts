import { Paper } from '@/lib/types';

export const samplePaper: Paper = {
  id: 'sample-001',
  title: 'The Effects of Short-Form Video Consumption on Sustained Attention in College Students',
  authors: 'Chen, L., Martinez, R., & Thompson, K. (2024)',
  abstract:
    'This study investigates the relationship between habitual short-form video consumption (e.g., TikTok, Instagram Reels) and sustained attention capacity among college students. Using a mixed-methods approach combining experimental tasks with self-report measures, we found that heavy short-form video users demonstrated significantly shorter attention spans on continuous performance tasks compared to light users. These findings have implications for understanding how digital media habits may reshape cognitive capacities in emerging adults.',
  sections: [
    {
      id: 1,
      title: 'Introduction',
      type: 'introduction',
      content: `The rapid proliferation of short-form video platforms such as TikTok, Instagram Reels, and YouTube Shorts has fundamentally altered how young adults consume information. Unlike traditional media formats that require sustained engagement over extended periods, these platforms deliver content in brief, rapidly sequenced clips typically lasting 15 to 60 seconds. This shift raises important questions about how habitual consumption of such content may influence cognitive processes, particularly sustained attention—the ability to maintain focus on a task or stimulus over prolonged periods.

Sustained attention is a foundational cognitive capacity that underpins academic performance, professional productivity, and overall well-being. Research in cognitive psychology has long established that sustained attention is not a fixed trait but rather a malleable capacity shaped by environmental demands and behavioral patterns. The "use it or lose it" principle suggests that cognitive capacities not regularly exercised may atrophy over time, while those frequently engaged may strengthen.

Despite growing public concern about the attentional consequences of short-form media, empirical research remains limited. Most existing studies rely on correlational designs or self-report measures, making it difficult to establish causal relationships. Furthermore, few studies have employed objective behavioral measures of attention alongside media consumption data.

The present study addresses these gaps by examining the relationship between short-form video consumption habits and performance on standardized sustained attention tasks among college students. We hypothesized that heavier consumption of short-form video content would be associated with reduced performance on continuous performance tasks, even after controlling for potential confounding variables such as sleep quality, overall screen time, and baseline cognitive ability.`,
      wordCount: 248,
    },
    {
      id: 2,
      title: 'Literature Review: Attention and Media',
      type: 'literature_review',
      content: `The relationship between media consumption and attention has been a subject of scholarly inquiry since the advent of television. Early research by Anderson and Levin (1976) demonstrated that the formal features of television—rapid cuts, zooms, and sound effects—could elicit orienting responses that maintained children's visual attention without necessarily engaging higher-order cognitive processing. This distinction between "bottom-up" attentional capture and "top-down" sustained attention proved foundational for subsequent research.

More recently, scholars have applied the concept of "media multitasking" to understand how simultaneous engagement with multiple media streams may fragment attention. Ophir, Nass, and Wagner (2009) found that heavy media multitaskers performed worse on task-switching paradigms and were more susceptible to interference from irrelevant stimuli. However, subsequent replication attempts have yielded mixed results, suggesting that the relationship may be more nuanced than initially proposed.

The specific case of short-form video represents a novel challenge distinct from traditional television or even general internet use. The defining feature of platforms like TikTok is not merely brevity but the algorithmic curation of an endless stream of heterogeneous content. Each clip presents a new context, narrative, and emotional tone, requiring rapid cognitive reorientation. Loh and Kanai (2016) argued that such environments may train "exogenous" attention at the expense of "endogenous" attention—the voluntary, goal-directed form most relevant to academic and professional tasks.

Critically, the existing literature has not adequately addressed whether observed associations between media use and attention reflect causal effects of media on cognition, or whether individuals with pre-existing attentional difficulties are simply more drawn to stimulating media formats. The present study attempts to address this ambiguity through its methodological design.`,
      wordCount: 267,
    },
    {
      id: 3,
      title: 'Literature Review: Theoretical Framework',
      type: 'literature_review',
      content: `Our theoretical framework draws on three complementary perspectives: cognitive load theory, the displacement hypothesis, and neuroplasticity research.

Cognitive load theory (Sweller, 1988) posits that working memory has limited capacity, and that learning is impaired when this capacity is overwhelmed. Applied to short-form video consumption, the rapid context-switching between unrelated clips may create a form of "residual cognitive load" that persists beyond individual viewing sessions. If the brain becomes habituated to processing information in brief, decontextualized bursts, the sustained integration of information required for deep reading or complex problem-solving may become increasingly effortful.

The displacement hypothesis (Neuman, 1988) offers a simpler mechanism: time spent on short-form video displaces time that might otherwise be spent on activities that build sustained attention, such as reading, playing musical instruments, or engaging in extended conversation. This account does not require that short-form video actively damages attention, only that it crowds out attention-building activities.

Neuroplasticity research provides the biological substrate for both accounts. Studies using functional MRI have shown that sustained attention tasks activate a network including the dorsolateral prefrontal cortex, anterior cingulate cortex, and right inferior frontal gyrus. Jha, Krompinger, and Baime (2007) demonstrated that attention-related neural circuits respond to training—mindfulness meditation practice strengthened activation in these regions. By extension, environments that consistently demand only brief, reactive attention may lead to relative weakening of sustained attention circuits through a "use-dependent" plasticity mechanism.

Together, these frameworks suggest multiple pathways through which heavy short-form video consumption could reduce sustained attention capacity, while acknowledging that the direction of causality remains an open empirical question.`,
      wordCount: 262,
    },
    {
      id: 4,
      title: 'Research Method',
      type: 'method',
      content: `We employed a mixed-methods design combining behavioral assessment with survey measures. Participants were 246 undergraduate students (Mage = 20.3, SD = 1.8; 62% female) recruited from a large public university in the western United States. Participants were compensated with course credit.

Short-form video consumption was measured using a 7-day screen time diary. Participants reported daily minutes spent on TikTok, Instagram Reels, YouTube Shorts, and similar platforms. Based on median split, participants were classified as heavy users (M = 94.2 min/day, SD = 31.5) or light users (M = 22.7 min/day, SD = 12.4).

Sustained attention was assessed using the Continuous Performance Task (CPT-III), a well-validated measure requiring participants to respond to target stimuli while inhibiting responses to non-targets over a 14-minute period. Key dependent variables included hit rate, false alarm rate, and the sensitivity index d-prime. A secondary measure, the Attention Network Test (ANT), assessed alerting, orienting, and executive attention networks separately.

Control variables included the Pittsburgh Sleep Quality Index (PSQI), the Shipley-2 vocabulary test as a proxy for crystallized intelligence, total daily screen time (measured via phone settings), and the Adult ADHD Self-Report Scale (ASRS) to screen for pre-existing attentional difficulties.

Participants completed all measures in a single 90-minute laboratory session. The CPT-III was administered first to minimize fatigue effects, followed by the ANT, then self-report questionnaires. All behavioral tasks were administered on identical 24-inch monitors in individually partitioned testing rooms.`,
      wordCount: 241,
    },
    {
      id: 5,
      title: 'Findings: Behavioral Performance',
      type: 'finding',
      content: `Heavy short-form video users demonstrated significantly worse performance on the CPT-III compared to light users. Specifically, heavy users showed lower hit rates (M = 0.82, SD = 0.09) than light users (M = 0.91, SD = 0.06), t(244) = 9.34, p < .001, d = 1.19. False alarm rates were also elevated in the heavy-use group (M = 0.14, SD = 0.07) relative to the light-use group (M = 0.07, SD = 0.04), t(244) = 9.87, p < .001, d = 1.26. The overall sensitivity index d-prime confirmed reduced discriminability among heavy users (M = 2.41 vs. 3.12), representing a large effect size.

On the ANT, group differences were specific to the executive attention network. Heavy users showed larger conflict effects (M = 112ms, SD = 28) than light users (M = 89ms, SD = 24), indicating greater difficulty resolving response competition. No significant group differences emerged for alerting or orienting networks, suggesting that the attentional deficit associated with heavy short-form video use is specific to top-down executive control rather than reflecting a general arousal or orienting deficit.

Importantly, these differences remained significant after controlling for sleep quality, total screen time, vocabulary scores, and ASRS scores in a series of ANCOVAs. The ASRS covariate is particularly noteworthy: even after statistically removing variance associated with pre-existing ADHD symptoms, the group difference in CPT performance persisted (F(1, 239) = 34.2, p < .001, partial eta-squared = 0.13), suggesting the effect is not merely an artifact of individuals with attentional difficulties gravitating toward stimulating media.`,
      wordCount: 254,
    },
    {
      id: 6,
      title: 'Findings: Dose-Response and Mediation',
      type: 'finding',
      content: `To examine whether the relationship between short-form video use and attention was graded rather than categorical, we conducted a dose-response analysis treating daily minutes as a continuous predictor. A nonlinear regression revealed a negative decelerating function: attention performance declined steeply between 0 and 60 minutes of daily use, then plateaued at higher levels of consumption. This pattern suggests that even moderate use (30-60 minutes/day) may carry attentional costs, but that additional consumption beyond one hour yields diminishing marginal harm.

Mediation analysis using PROCESS Model 4 (Hayes, 2018) with 10,000 bootstrap samples tested whether the displacement of reading time mediated the relationship between short-form video use and CPT performance. Results indicated a significant indirect effect through reading displacement (ab = -0.08, 95% CI [-0.14, -0.03]), accounting for approximately 23% of the total effect. However, the direct effect remained substantial and significant (c' = -0.27, p < .001), indicating that displacement of reading alone cannot fully explain the association.

An exploratory analysis examined whether the content diversity of consumed videos (measured by the number of distinct content categories reported) moderated the effect. Greater content diversity was associated with larger attentional deficits (interaction B = -0.04, p = .02), consistent with the theory that frequent cognitive reorientation between unrelated content types is particularly taxing to sustained attention circuits. Videos consumed in a single content category (e.g., only cooking videos) showed a weaker association with attention outcomes.`,
      wordCount: 237,
    },
    {
      id: 7,
      title: 'Conclusions and Implications',
      type: 'conclusion',
      content: `This study provides evidence that heavy consumption of short-form video content is associated with reduced sustained attention capacity in college students, as measured by standardized behavioral tasks. The effect is robust to controls for sleep, general screen time, crystallized intelligence, and pre-existing attentional difficulties, and appears specific to the executive attention network responsible for top-down cognitive control.

Several limitations warrant acknowledgment. The cross-sectional design precludes causal inference; longitudinal or experimental studies are needed to establish whether short-form video consumption causes attentional decline or whether individuals with lower sustained attention are preferentially drawn to this media format. Our reliance on self-reported media consumption, while common in the field, introduces measurement error. Future research should incorporate objective usage data obtained directly from device APIs.

The practical implications are nonetheless significant. If even partial causality is confirmed, the ubiquity of short-form video platforms raises concerns about population-level shifts in attentional capacity, particularly among young adults in critical periods of cognitive and academic development. Educational institutions may need to explicitly scaffold sustained attention exercises into curricula, much as physical education scaffolds bodily health.

From a design ethics perspective, our findings add to growing evidence that platform features optimized for engagement—algorithmic content curation, infinite scroll, variable-ratio reinforcement—may carry cognitive externalities not captured by current regulatory frameworks. We call for interdisciplinary research combining cognitive neuroscience, media studies, and human-computer interaction to develop evidence-based guidelines for healthy media consumption patterns.`,
      wordCount: 231,
    },
  ],
};
