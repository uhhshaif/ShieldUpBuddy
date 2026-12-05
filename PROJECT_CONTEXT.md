# SHIELDUPBUDDY — MASTER PROJECT SPECIFICATION

**Project Title:** ShieldUpBuddy: A Gamified AI Based Cybersecurity Awareness Application for Elderly in Malaysia

**University:** Universiti Malaya

**Faculty:** Faculty of Computer Science and Information Technology

**Programme:** Software Engineering

**Course:** WIA3002/WIB3002 Academic Project I

**Semester:** Semester 1, Session 2026/2027

**Project Stage:** Academic Project I (AP1)

**Document Purpose:** Provide Codex with the authoritative project requirements and development instructions based on the latest ShieldUpBuddy academic report.

---

# 1. PROJECT OVERVIEW

ShieldUpBuddy is a proposed gamified, AI-based cybersecurity awareness web application designed for elderly Malaysians aged 60 years and above.

The application aims to improve cybersecurity awareness through interactive learning activities, simulated online scam scenarios, quizzes, educational feedback, missions, points, achievement badges and adaptive difficulty.

The application helps elderly users practise recognising online threats and making safer decisions when using digital services.

ShieldUpBuddy is an educational awareness application. It is NOT a real-time scam detection, prevention or cybersecurity protection system.

## Important development boundary

This is an Academic Project I prototype, not a fully developed commercial application.

The overall system design describes the intended application, but AP1 implementation will focus on a small, coherent and functional end-to-end learning flow.

Some advanced backend integration, expanded learning content and comprehensive evaluation may be addressed in Academic Project II (AP2).

Do not attempt to implement every proposed feature simultaneously.

Follow the development stages and distinguish between:

- Features already implemented.
- Features partially implemented.
- Features planned for AP1.
- Features proposed for AP2.
- Features requiring supervisor confirmation.

Do not claim that a planned feature is completed unless it has actually been implemented and tested.

# 2. PROJECT OBJECTIVES

The project has four objectives:

1. To review existing studies and applications on cybersecurity awareness and gamification for older adults, and identify the gaps in the Malaysian context.

2. To identify common online threats, cybersecurity awareness needs and usability requirements of elderly Malaysian users through surveys and/or interviews involving elderly individuals, family members and caregivers.

3. To design and develop a prototype of ShieldUpBuddy (Academic Project I), a gamified application with scenario-based learning, quizzes, rewards and adaptive difficulty.

4. To evaluate the usability (System Usability Scale) and the learning effect (pre/post awareness test) of ShieldUpBuddy with elderly participants.

The report states that Objectives 1–3 are carried out in AP1. Objective 4 is planned for AP2, subject to supervisor confirmation.

Do not perform or report AP2 participant evaluation as completed AP1 work.

# 3. TARGET USERS AND SYSTEM ACTORS

## 3.1 Primary User — Elderly User

The primary users are elderly Malaysians aged 60 years and above.

They may have different levels of:

- Digital literacy.
- Cybersecurity knowledge.
- Familiarity with smartphones and computers.
- Reading preferences.
- Confidence when using digital services.

The interface must be designed around their accessibility and usability needs.

The elderly user should be able to:

- Register an individual learning account.
- Log in and log out.
- View the dashboard.
- Select cybersecurity topics.
- Complete scenarios and quizzes.
- Receive educational feedback.
- Complete learning missions.
- View progress and achievements.
- Adjust text size.

## 3.2 Supporting Actor — Administrator / Content Reviewer

An authorised administrator or content reviewer is responsible for reviewing AI-generated educational material.

Responsibilities:

- Review draft scenarios and explanations.
- Check factual accuracy.
- Check clarity and suitability for elderly learners.
- Check relevance to the Malaysian context.
- Approve or reject educational content.

A restricted review process may be used instead of a complete administrator dashboard.

Do not build an extensive content management platform unless specifically required.

## 3.3 External System — External AI Service

The external AI service supports the generation of draft cybersecurity scenarios and explanations.

Requests must be handled through the backend.

## 3.4 Family Members and Caregivers

Family members and caregivers are research stakeholders.

They may assist elderly individuals with technology and provide observations during requirements elicitation.

They are not separate application actors in the preliminary system design.

Do not create separate caregiver accounts unless the project scope is formally changed.

# 4. CYBERSECURITY AWARENESS TOPICS

The application covers seven cybersecurity awareness topics.

All seven must be represented in the overall application scope.

However, the AP1 prototype may implement a limited number of representative learning activities.

## Topic 1 — Phone Call and Impersonation Scams

Examples:
- Fraudulent callers pretending to be government authorities.
- Individuals impersonating police officers.
- Fake bank representatives.
- Callers attempting to obtain sensitive information.

## Topic 2 — Phishing Messages and Fake Links

Examples:
- Suspicious SMS messages.
- Fraudulent WhatsApp messages.
- Fake email links.
- Messages pretending to come from legitimate organisations.

## Topic 3 — Online Shopping Scams

Examples:
- Fraudulent online sellers.
- Misleading product offers.
- Non-delivery of purchased products.

## Topic 4 — Love and Relationship Scams

Examples:
- Fraudulent online relationships.
- Individuals gaining trust through deception.
- Requests for money under false circumstances.

## Topic 5 — Investment and Loan Scams

Examples:
- Fraudulent investment schemes.
- Unrealistic financial promises.
- Non-existent loan offers.

## Topic 6 — Family Emergency Scams

Examples:
- Individuals impersonating family members.
- Fake emergency situations.
- Urgent requests for financial assistance.

## Topic 7 — Weak Passwords and Account Safety

Examples:
- Unsafe password practices.
- Sharing one-time passwords (OTPs).
- Inadequate account protection.

Learning scenarios must use fictional information. Never request actual passwords, OTPs, banking credentials or financial information.

# 5. TECHNOLOGY STACK

The report specifies the following proposed technologies.

## Frontend

- React.
- JavaScript.
- CSS.
- Responsive web application.

## Backend and database

- Firebase Authentication.
- Cloud Firestore.
- Secure backend functions for operations requiring authoritative validation or external service credentials.

## Artificial Intelligence

- External AI API.
- The exact provider, model, pricing and deployment arrangement remain subject to technical feasibility and supervisor confirmation.

## Adaptive Difficulty

- Deterministic, rule-based adaptive difficulty.
- May be implemented using JavaScript in the backend.
- A separate Python machine-learning service is not required by the current report.

## Development environment

Use the existing development environment and project structure where practical.

Do not assume that a particular build tool, framework extension, database alternative or hosting provider is compulsory unless it is already being used or has been approved.

Before adding dependencies or changing the project setup, inspect the existing project and explain the reason.

# 6. FUNCTIONAL REQUIREMENTS

Preserve the exact functional requirement IDs from Table 5.1 of the report.

| ID | Function | Required behaviour |
|---|---|---|
| FR01 | User Registration | Allow users to create an individual account. |
| FR02 | User Authentication | Allow registered users to log in and log out securely. |
| FR03 | User Dashboard | Display available learning activities, achievements and individual learning progress. |
| FR04 | Topic Selection | Allow users to select from the seven cybersecurity awareness topics. |
| FR05 | Scenario-Based Learning | Present simulated cybersecurity scenarios for recognising online threats and making safer decisions. |
| FR06 | Interactive Quizzes | Allow users to answer cybersecurity awareness questions and submit responses. |
| FR07 | Educational Feedback | Provide feedback and explanations after answer submission. |
| FR08 | Learning Missions | Provide structured cybersecurity learning missions. |
| FR09 | Points System | Award points for correct answers and completed learning activities. |
| FR10 | Achievement Badges | Award badges when predefined learning milestones are reached. |
| FR11 | Progress Tracking | Record and display individual learning progress and performance. |
| FR12 | Adaptive Difficulty | Adjust learning difficulty using performance-based rules. |
| FR13 | AI Content Generation | Support generation of educational scenarios and explanations through an external AI service. |
| FR14 | Content Validation | Support review and validation of AI-generated content before availability to users. |
| FR15 | Accessibility Settings | Allow users to adjust text size according to their reading preferences. |

The prototype should prioritise a small, coherent end-to-end learning flow.

Do not silently change requirement IDs or introduce unrelated functional requirements.

# 7. NON-FUNCTIONAL REQUIREMENTS

Preserve the requirements from Table 5.2.

| ID | Category | Required behaviour |
|---|---|---|
| NFR01 | Usability | Provide consistent navigation, clearly labelled controls and simple instructions. |
| NFR02 | Accessibility | Provide readable text, adequate contrast, large interactive controls and adjustable text size. |
| NFR03 | Responsive Design | Adapt ordinary learning content to smartphone, tablet and desktop widths without horizontal scrolling. |
| NFR04 | Compatibility | Support selected modern versions of Chrome, Edge, Firefox and Safari, subject to testing. |
| NFR05 | Performance | Keep routine learning interactions responsive and show loading status for operations that take longer. |
| NFR06 | Security | Use authenticated sessions, encrypted communication and appropriate access control. |
| NFR07 | Privacy | Minimise personal information and restrict access to individual learning records. |
| NFR08 | Reliability | Persist attempts, progress and rewards consistently and prevent duplicate reward processing. |
| NFR09 | Maintainability | Organise the application into modular and reusable components. |
| NFR10 | Content Accuracy | Review scenarios, answers and AI-generated explanations before publication. |
| NFR11 | Error Handling | Display clear error messages and allow safe retry where appropriate. |
| NFR12 | Learning Flexibility | Allow activities to be completed at the user's own pace without compulsory time limits. |

# 8. USER INTERFACE AND ACCESSIBILITY

The application is designed for elderly Malaysians.

Accessibility must be considered throughout development.

## Mandatory design considerations

- Large and readable typography.
- High colour contrast.
- Clearly labelled buttons.
- Large touch-friendly interactive elements.
- Simple and consistent navigation.
- Understandable instructions.
- Clear correct and incorrect answer indicators.
- Constructive educational explanations.
- Adjustable text size.
- Responsive mobile-first layout.
- Support for smartphones, tablets, laptops and desktop computers.
- Avoid excessive information on a single screen.
- Do not rely solely on icons or colours to communicate information.
- Avoid unnecessary animations and visual clutter.
- Do not impose compulsory countdown timers.

The design should be engaging and polished without compromising accessibility.

## Figma reference

The Figma prototype is the visual reference for the React interface.

The planned prototype screens are:

1. Login and Registration.
2. Dashboard.
3. Topic and Activity Selection.
4. Scenario, Quiz and Feedback.
5. Completion Summary.
6. Progress and Badges.
7. Settings.

The dashboard provides access to learning activities, missions, progress, achievements and settings.

The learning interface should demonstrate:

- A simulated cybersecurity scenario.
- Answer selection.
- Correct-answer feedback.
- Incorrect-answer feedback.
- Educational explanations.
- A next-action option.
- Activity completion.

Use the existing Figma design as the visual reference where available.

Do not replace it with a generic interface without discussing the change first.

# 9. SYSTEM ACTORS AND USE CASES

The report identifies the following actors and use cases.

## Elderly User

- UC01 — Register Account.
- UC02 — Log In.
- UC03 — Log Out.
- UC04 — View Dashboard.
- UC05 — Select Learning Topic.
- UC06 — Complete Scenario.
- UC07 — Complete Quiz.
- UC08 — Complete Mission.
- UC09 — View Progress and Badges.
- UC10 — Adjust Text Size.

## Administrator / Content Reviewer and External AI Service

- UC11 — Generate Educational Content.
- UC12 — Review and Validate Content.

Educational feedback, point calculation, badge allocation and adaptive difficulty adjustment are internal system operations rather than independent actor goals.

Keep the implementation consistent with this system boundary.

# 10. SYSTEM ARCHITECTURE

The proposed architecture separates the following components.

## 10.1 React Frontend

Responsibilities:

- Responsive navigation.
- Learning activities.
- Answer submission interface.
- Educational feedback.
- Progress display.
- Reading preferences.

## 10.2 Firebase Authentication

Responsibilities:

- Account registration.
- Sign-in.
- Session identity.

## 10.3 Secure Backend Functions

Responsibilities:

- Verify user identity and permissions.
- Validate submitted answers.
- Calculate rewards.
- Update difficulty.
- Manage AI requests.

## 10.4 Cloud Firestore

Responsibilities:

- Store approved learning content.
- Store user profiles.
- Store attempts.
- Store progress.
- Store rewards and achievements.

## 10.5 External AI API

Responsibilities:

- Generate draft cybersecurity scenarios.
- Generate draft educational explanations.

The external service must not receive participant personal information.

## 10.6 Content Review Process

Responsibilities:

- Review generated educational content.
- Approve or reject draft material.
- Ensure only approved content is published.

## Security requirements

- Never expose secret API keys in frontend code.
- Store external API credentials in protected server configuration.
- Enforce server-side identity and access checks.
- Restrict access to private learning records.
- Do not expose correct answers before answer submission.
- Only published and approved activities should be available to learners.
- Keep research questionnaire responses separate from application account records.
- Use fictional development and demonstration data.

The exact Firebase deployment arrangement and AI provider remain subject to technical feasibility and supervisor confirmation.

# 11. DATABASE DESIGN — CLOUD FIRESTORE

The proposed database is Cloud Firestore.

Firestore uses collections and documents rather than traditional relational database tables.

Preserve the proposed collection names from Table 5.6.

## 11.1 users

Document identifier: Firebase Authentication UID.

Example fields:

- displayName
- textSize
- totalPoints
- createdAt

The Firebase Authentication UID identifies the user.

## 11.2 topics

Document identifier: topicId.

Example fields:

- title
- description
- order
- active

## 11.3 activities

Document identifier: activityId.

Example fields:

- topicId
- type
- difficulty
- title
- status
- source
- reviewedAt

The activity type identifies a scenario, quiz or mission.

## 11.4 questions

Document identifier: questionId.

Example fields:

- activityId
- prompt
- options
- correctOptionId
- explanation
- order

Questions belong to learning activities.

Correct answers must remain in restricted records and must not be returned to the frontend before answer submission.

## 11.5 progress

Logical document identifier: userId + topicId.

Example fields:

- userId
- topicId
- currentLevel
- completedActivityIds
- updatedAt

A progress record refers to one user and one topic.

Topic progress is maintained separately for each learner.

## 11.6 attempts

Document identifier: unique attemptId.

Example fields:

- userId
- activityId
- score
- totalQuestions
- answerResults
- pointsAwarded
- rewarded
- completedAt

An attempt refers to one user and one activity.

The attempt identifier is retained for retries to avoid processing the same submission more than once.

## 11.7 badges

Document identifier: badgeId.

Example fields:

- title
- description
- criterionType
- criterionValue

## 11.8 userBadges

Logical document identifier: userId + badgeId.

Example fields:

- userId
- badgeId
- earnedAt

A user badge should be unique for each user and badge combination.

## Database rules

- These are logical references, not SQL foreign keys.
- Validate document references in application logic.
- Prevent duplicate reward processing.
- Use backend-controlled transactions where feasible.
- Only published activities should be returned to learners.
- Correct answers and draft content must remain restricted.
- Account information should be limited to what is necessary.
- Research questionnaire responses must not be copied into the application database.

For the initial prototype, a mission may be represented as a self-contained set of questions. More complex missions involving multiple activities may require additional references in a later iteration.

Do not introduce a relational database unless the architecture is formally revised.

# 12. MAIN LEARNING WORKFLOW

The learner workflow must follow the report's Figure 5.5.

1. User accesses the application.
2. User registers or logs in.
3. Dashboard is displayed.
4. User selects a cybersecurity topic.
5. User chooses an available learning activity.
6. The system loads approved content at the current difficulty level.
7. User submits an answer.
8. The system validates the answer.
9. The system displays educational feedback and an explanation.
10. If additional questions remain, the answer-and-feedback sequence repeats.
11. When the activity is completed, the backend records the attempt.
12. Points and progress are updated.
13. Badge criteria are checked.
14. Adaptive difficulty is evaluated for subsequent activities.
15. A completion summary is displayed.
16. The user may return to the dashboard or continue learning.

Additional rules:

- No compulsory countdown timer.
- Display clear status information during longer operations.
- Provide clear error messages.
- Allow safe retries where appropriate.
- Repeated submissions must not duplicate rewards.

# 13. GAMIFICATION MECHANISM

Follow the proposed reward rules in Table 5.7.

| Learning event | Proposed reward |
|---|---|
| Correct answer | 10 points per correct answer |
| Completed scenario | 20 additional points on eligible completion |
| Completed mission | 50 additional points on eligible completion |
| Incorrect answer | No points awarded for the answer and no deduction |
| Complete all required activities in a topic | Award the corresponding topic badge once |
| Complete all seven topics | Award an overall completion badge once |

## Additional rules

- Incorrect answers must never deduct existing points.
- Rewards should encourage learning rather than competition.
- Completion bonuses should be awarded once per activity per user.
- Repeated practice should continue to provide educational feedback.
- Repeated submissions with the same attempt identifier must return the existing result.
- The backend calculates points from validated answers.
- Badge awards must not be duplicated.
- Validated attempt completion, points and progress should be committed together where feasible.

These are proposed initial reward values, not empirically validated values.

Do not silently change the proposed values.

# 14. RULE-BASED ADAPTIVE DIFFICULTY

This is an important feature of ShieldUpBuddy.

The report specifies a deterministic rule-based adaptive mechanism.

It does NOT require a separate machine-learning model.

## 14.1 Difficulty Levels

**Beginner**
- Basic cybersecurity concepts.
- Easily recognisable warning signs.

**Intermediate**
- More detailed scenarios.
- Require users to evaluate several warning signs.

**Advanced**
- More complex simulated situations.
- Require users to apply previously acquired cybersecurity knowledge.

A new learner starts at Beginner for each cybersecurity topic.

## 14.2 Performance Evaluation

After a scored activity is completed, the backend calculates accuracy using the most recent five eligible scored answers in the selected topic.

If fewer than five answers are available, the current difficulty remains unchanged.

Formula:

Accuracy = (Number of correct answers / Number of evaluated answers) × 100

## 14.3 Difficulty Adjustment Rules

| Recent accuracy | Difficulty adjustment |
|---|---|
| 80% or higher | Increase by one level, up to Advanced |
| 60% to below 80% | Retain the current difficulty |
| Below 60% | Decrease by one level, down to Beginner |
| Fewer than five scored answers | Retain the current level |

## 14.4 Important Implementation Rules

- Evaluate performance separately for each cybersecurity topic.
- Use the most recent five eligible scored answers.
- Do not adjust difficulty if fewer than five eligible answers are available.
- Apply the updated difficulty to the next learning activity.
- Never change difficulty during an activity.
- Limit each adjustment to one level.
- Beginner is the minimum level.
- Advanced is the maximum level.
- Keep the mechanism deterministic and explainable.
- Do not use AI to decide the difficulty level.

The five-answer window and thresholds are proposed heuristics that will be assessed during prototype testing.

# 15. AI CONTENT GENERATION AND VALIDATION

AI is used to support the generation of varied cybersecurity educational scenarios and explanatory feedback.

The AI mechanism is separate from adaptive difficulty.

- Adaptive difficulty determines the user's learning level through performance-based rules.
- AI supports the generation of educational content.

## 15.1 AI Request Structure

A structured request should contain:

- Cybersecurity topic.
- Difficulty level.
- Learning objective.
- Expected output format.

Do not include:

- Participant names.
- Account details.
- Survey responses.
- Passwords.
- Financial information.
- Other personal information.

## 15.2 Content Validation Workflow

Follow the proposed workflow in Figure 5.8.

1. Backend receives a content request.
2. Backend prepares the structured request.
3. External AI service generates draft educational content.
4. Backend checks the expected output structure.
5. Authorised content reviewer checks the draft.
6. Reviewer approves or rejects the material.
7. Rejected material is revised or discarded.
8. Only approved material is published.
9. Learners use approved scenarios and reviewed explanations.

## 15.3 Review Criteria

The reviewer must assess:

- Factual accuracy.
- Clarity.
- Relevance to the Malaysian context.
- Suitability for elderly learners.
- Appropriateness of the recommended safe action.

## 15.4 AI Integration Constraints

- Runtime educational feedback should use reviewed explanations rather than unverified live AI responses.
- If the AI service is unavailable, the application must continue using existing approved content.
- AI-generated output is draft educational material, not an authoritative cybersecurity diagnosis.
- The specific AI provider, model, pricing and deployment scope require technical feasibility and supervisor confirmation.

For AP1, reviewed AI-generated sample content may demonstrate the workflow without requiring live integration for every learning activity.

Do not build a general-purpose chatbot. The report describes AI-assisted educational content generation, not a public conversational assistant.

# 16. OUT-OF-SCOPE FUNCTIONALITIES

The following are explicitly excluded:

- Native Android application development.
- Native iOS application development.
- Real-time scam detection and prevention.
- Automated blocking of fraudulent calls and messages.
- Antivirus and malware detection.
- Integration with banking or financial transaction systems.

ShieldUpBuddy focuses on cybersecurity education and awareness through simulated learning activities.

Do not introduce these excluded features.

# 17. AP1 IMPLEMENTATION PLAN

Follow the proposed stages in Table 5.10.

## Stage 1 — Project Setup

- Create or inspect the React project.
- Organise reusable interface components.
- Organise application routes.

## Stage 2 — Interface Prototype

- Implement the responsive dashboard.
- Implement topic selection.
- Implement learning screens.
- Reproduce the intended Figma learning experience.

## Stage 3 — Authentication and Storage

- Configure Firebase.
- Implement authentication.
- Implement the database model.
- Configure access controls.

## Stage 4 — Learning Module

- Implement approved sample activities.
- Implement answer submission.
- Implement educational feedback.

## Stage 5 — Progress and Rewards

- Persist learning attempts.
- Update progress.
- Calculate points.
- Award badges.
- Apply backend validation.

## Stage 6 — Adaptive Difficulty

- Implement the proposed performance-based rules.
- Test the accuracy thresholds.
- Test the difficulty boundaries.

## Stage 7 — AI Content Workflow

- Demonstrate reviewed AI-generated content.
- Implement secure API integration where feasible.

## Stage 8 — Integration and Refinement

- Test end-to-end behaviour.
- Resolve identified issues.
- Refine accessibility and responsive design.

## AP1 scope limitation

The initial prototype may contain a limited set of representative learning activities.

All seven cybersecurity topics remain within the overall project scope, but the number of fully developed activities and depth of AP1 implementation must be confirmed with the supervisor.

Do not expand AP1 unnecessarily.

# 18. SYSTEM TESTING

Follow the preliminary system test plan in Table 5.11.

| Test ID | Requirements | Test scenario | Expected result |
|---|---|---|---|
| TC01 | FR01–FR02 | Register, log in and log out using valid test data. | A valid session is established and terminated correctly. |
| TC02 | FR03–FR08 | Select a topic, submit answers and complete a learning activity. | Approved content, explanations and completion summary are displayed. |
| TC03 | FR09–FR11, NFR08 | Complete an activity and retry the same submission. | Points and progress are recorded once, and badges are not duplicated. |
| TC04 | FR12 | Test fewer than five answers, accuracy thresholds and difficulty boundaries. | Difficulty is retained, increased or decreased according to the proposed rules. |
| TC05 | FR13–FR14, NFR10 | Submit invalid, rejected and approved draft content. | Only approved and valid content is available to learners. |
| TC06 | FR15, NFR01–NFR04 | Increase text size and test narrow, medium and wide layouts. | Content remains readable and controls remain accessible. |
| TC07 | NFR06–NFR07 | Attempt to access another test user's records or restricted content. | Unauthorised access is denied. |
| TC08 | NFR05, NFR11–NFR12 | Simulate a failed request or delayed response. | Clear status information is displayed, and retries do not duplicate rewards. |

These are proposed test cases and expected results.

Do not claim that a test has passed until it has actually been executed.

Record:

- Actual test result.
- Pass or fail status.
- Screenshots where appropriate.
- Errors encountered.
- Corrections made.

# 19. AP2 PARTICIPANT EVALUATION

Participant evaluation is planned for AP2, subject to supervisor confirmation and applicable research approvals.

The proposed participants are eligible elderly Malaysians aged 60 years and above.

Family members and caregivers who complete the requirements questionnaire must not be substituted for elderly learners in the planned usability and learning effectiveness evaluation.

## Proposed evaluation stages

1. Participant recruitment and consent.
2. Pre-test cybersecurity awareness assessment.
3. Application usage.
4. Post-test cybersecurity awareness assessment.
5. System Usability Scale (SUS).
6. Data analysis.

The pre-test and post-test should cover the same learning objectives with comparable difficulty.

Assistance provided to participants and deviations from the planned procedure should be recorded where relevant.

The evaluation must:

- Use fictional learning scenarios.
- Never request actual credentials.
- Never request payments or financial details.
- Allow participants to proceed at a comfortable pace.
- Allow participants to stop without penalty.

## Learning assessment analysis

For each participant:

Score Difference = Post-Test Score − Pre-Test Score

Paired score differences will be summarised using appropriate descriptive statistics.

Any additional statistical test should be selected after considering the sample size, data distribution and evaluation design, with supervisor guidance.

An improvement in a single-group pre-test/post-test evaluation cannot independently establish causation or guarantee recognition of real-world scams.

## SUS scoring

SUS contains ten items with responses on a five-point Likert scale.

Scoring procedure:

- For odd-numbered items, subtract one from the participant's response.
- For even-numbered items, subtract the participant's response from five.
- Sum all adjusted item scores.
- Multiply the total adjusted score by 2.5.

SUS Score = Total Adjusted Score × 2.5

The resulting score ranges from 0 to 100. It is a usability score, not a percentage of correct answers.

Do not invent evaluation findings, SUS scores or improvements.

# 20. RESEARCH AND PRIVACY REQUIREMENTS

Requirements elicitation uses a Google Forms questionnaire.

The questionnaire targets:

- Elderly Malaysians aged 60 years and above.
- Adult family members who regularly interact with elderly Malaysians.
- Adult caregivers or individuals who regularly assist elderly Malaysians with digital technology.

The questionnaire includes:

- Participant Consent.
- Section A — Respondent Information.
- Section B — Elderly Respondents.
- Section C — Family Members and Caregivers.
- Section D — Application and Learning Preferences.
- Section E — Additional Feedback.

The two respondent groups must be analysed separately.

Do not confuse caregiver observations with elderly respondents' first-hand experiences.

## Data analysis

Use descriptive analysis where appropriate:

- Frequencies.
- Percentages.
- Suitable charts.
- Tables.
- Recurring themes from optional written comments.

For multiple-response questions, use the number of respondents answering each question as the denominator. Explain that percentages may exceed 100% when combined.

## Privacy and ethics

- Participation must be voluntary.
- Obtain the required consent.
- Do not request names, identification numbers, passwords or financial account details.
- Ask respondents to avoid identifying details in optional comments.
- Address applicable faculty requirements and supervisor guidance before distribution.
- Check survey configuration, access permissions, storage arrangements and retention periods.
- Keep research responses separate from application account records.
- Report findings in aggregate.
- Restrict access to raw responses to authorised research personnel.

Do not fabricate survey responses or present hypothetical results as actual findings.

# 21. PROJECT STATUS AND IMPLEMENTATION VERIFICATION

The current project repository must be inspected before any development decisions are made.

Do not assume that features are implemented simply because they are described in the report.

Codex must classify each feature as:

- Completed and verified.
- Partially implemented.
- Not implemented.
- Planned for AP1.
- Planned for AP2.
- Subject to supervisor confirmation.

Inspect the existing files and run the application before proposing major changes.

Do not assume that Firebase Authentication, Firestore, AI integration, persistent progress, rewards or adaptive difficulty are working until verified.

If the repository contains illustrative or simulated data, clearly identify it as such.

The report's Figure 5.13 is reserved for the actual working React prototype. Do not fabricate screenshots or claim that the implementation is complete.

# 22. CODEX DEVELOPMENT INSTRUCTIONS

The student is a beginner in software development.

Explain technical concepts and decisions clearly.

Work incrementally and follow the implementation stages in Section 17.

## Before making changes

1. Read this entire PROJECT_CONTEXT.md.
2. Read AGENTS.md if it exists.
3. Inspect the existing project structure.
4. Identify relevant existing files.
5. Understand the current implementation.
6. Explain what needs to be changed.
7. List the files that will be created or modified.
8. Explain how the changes relate to the report.

Do not modify unrelated files.

## During implementation

- Preserve the existing project structure where practical.
- Use reusable React components.
- Write readable JavaScript.
- Use semantic HTML.
- Provide accessible labels.
- Keep CSS organised.
- Avoid unnecessary dependencies.
- Avoid rewriting the entire application for a small feature.
- Preserve the Figma V2 visual direction.
- Maintain elderly-friendly accessibility.
- Do not put secret API keys in frontend code.
- Do not commit secrets or private research data.
- Keep demonstration data fictional.
- Follow the report's functional requirements and system architecture.

## After implementation

1. Explain exactly what was implemented.
2. List all files modified.
3. Explain how to test the changes.
4. Run an appropriate build check.
5. Report errors honestly.
6. Identify remaining work.
7. Do not claim success unless verified.

## When something is unclear

If a requirement is ambiguous, technically infeasible or conflicts with the report:

- Explain the issue.
- Identify the conflicting requirements.
- Suggest a suitable solution.
- Ask the student before making a major design decision.

Do not silently introduce new features or change the system architecture.

# 23. AUTHORITATIVE PROJECT RULE

The latest ShieldUpBuddy academic report is the primary source of project requirements.

This document summarises the project requirements and development constraints for coding assistance.

If existing code, an old design or a previous suggestion conflicts with the report, follow the report unless the student explicitly confirms an approved change.

Do not silently change:

- Project objectives.
- Functional requirement IDs.
- Non-functional requirement IDs.
- The seven cybersecurity topics.
- Proposed reward values.
- Adaptive difficulty thresholds.
- The Firestore collection names.
- The proposed system architecture.
- The AP1/AP2 boundaries.
- The project's out-of-scope functionalities.

The goal is to develop an accessible, functional and demonstrable Academic Project I prototype that accurately reflects the ShieldUpBuddy academic report.