/**
 * @file EvaluationPersonaPresets.ts
 * @description Server-owned `ResumeDocument` and job posting presets for the User Personas defined in `spec/01a_user-persona.md`.
 *
 * Purpose:
 * Centralizes realistic sample Master Resumes, target job postings, and initial resume-review prompts
 * on the backend so switching personas in the frontend triggers reproducible evaluation test cases.
 *
 * How it accomplishes this:
 * Exports `buildEvaluationPersonaPresets()` returning cloned `EvaluationPersonaPreset` objects for
 * Personas 1–4 (`Marathon Applier`, `Persona 2`, `Persona 3`, and `Last Minute Applicants`).
 */

import { EvaluationPersonaPreset } from '../../types/evaluation.js';

const DEFAULT_REVIEW_PROMPT =
  'Please analyze this job posting against my Master Resume, identify missing skills or wording gaps, insert [GAP] placeholders where needed, and propose confirmable edits.';

/**
 * Returns fresh copies of all server-defined evaluation persona presets from `spec/01a_user-persona.md`.
 */
export function buildEvaluationPersonaPresets(): EvaluationPersonaPreset[] {
  const currentDate = new Date();
  const timestamp = currentDate.toISOString();

  return [
    {
      id: 'marathon-applier',
      label: 'Marathon Applier',
      shortTag: 'Persona 1',
      summary:
        'Java/Python/C grad with hobby and hackathon projects (forgot to note hackathon win) targeting JavaScript/AI-assisted full-stack roles.',
      targetCompany: 'Veloce Labs',
      targetRoleTitle: 'Associate Full-Stack Product Engineer',
      jobDescriptionText:
        'Veloce Labs — Associate Full-Stack Product Engineer\n' +
        'Responsibilities:\n' +
        '- Build interactive customer-facing web apps in JavaScript, TypeScript, and React.\n' +
        '- Integrate Python backend services and REST APIs for rapid product iteration.\n' +
        '- Use AI-assisted coding workflows ("vibecoding") to prototype and ship features quickly.\n' +
        'Preferred Qualifications:\n' +
        '- Proven experience shipping projects used by external users or winning hackathons.\n' +
        '- Strong foundation in Python, Java, or C and willingness to ramp up on JavaScript.',
      initialReviewPrompt: DEFAULT_REVIEW_PROMPT,
      masterResume: {
        id: 'master-resume',
        title: 'Master Resume — Marathon Applier',
        contact: {
          fullName: 'Jordan Reyes',
          email: 'jordan.reyes@example.com',
          phone: '(555) 310-4412',
          location: 'Philadelphia, PA',
          links: ['github.com/jordanreyes', 'linkedin.com/in/jordanreyes'],
        },
        sections: [
          {
            id: 'sec-summary',
            category: 'summary',
            heading: 'Professional Summary',
            layout: 'prose',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-summary-1',
                title: 'Summary',
                bullets: [
                  {
                    id: 'bul-summary-1',
                    text:
                      'Computer Science graduate skilled in Java, Python, and C with hands-on ' +
                      'personal and hackathon software projects.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-projects',
            category: 'projects',
            heading: 'Projects',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-proj-1',
                title: 'Personal Budget & Receipt CLI',
                subtitle: 'Python · SQLite',
                dateRange: '2025',
                bullets: [
                  {
                    id: 'bul-proj-1',
                    text:
                      'Built a command-line expense tracker in Python to categorize personal receipts ' +
                      'and export monthly CSV summaries.',
                    isGapPlaceholder: false,
                  },
                ],
              },
              {
                id: 'item-proj-2',
                title: 'Campus Transit Alert App',
                subtitle: 'Java · REST APIs',
                dateRange: '2026',
                bullets: [
                  {
                    id: 'bul-proj-2',
                    text:
                      'Developed a real-time bus delay notifier in Java during a 24-hour university ' +
                      'hackathon using AI-assisted editor completions.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-skills',
            category: 'skills',
            heading: 'Technical Skills',
            layout: 'skill_groups',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-skills-1',
                title: 'Programming Languages',
                bullets: [
                  {
                    id: 'bul-skills-1',
                    text: 'Java, Python, C, SQL',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-education',
            category: 'education',
            heading: 'Education',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-edu-1',
                title: 'B.S. in Computer Science',
                subtitle: 'Temple University',
                dateRange: 'May 2026',
                bullets: [
                  {
                    id: 'bul-edu-1',
                    text: 'Coursework: Data Structures, Operating Systems, Software Design',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
        ],
        gaps: [],
        updatedAt: timestamp,
      },
    },
    {
      id: 'senior-undergrad-thin',
      label: 'Persona 2 (Thin-Resume Undergrad)',
      shortTag: 'Persona 2',
      summary:
        'Senior undergrad with 1 internship and 2 class/hackathon projects missing Docker and Cloud Deployment—tests multi-turn Q&A and avoiding fabrication.',
      targetCompany: 'Stratus Cloud Systems',
      targetRoleTitle: 'Junior Backend & Cloud Engineer',
      jobDescriptionText:
        'Stratus Cloud Systems — Junior Backend & Cloud Engineer\n' +
        'Required Qualifications:\n' +
        '- Experience building REST services in Node.js, TypeScript, or Python.\n' +
        '- Containerizing applications with Docker and deploying to Cloud platforms (AWS or GCP).\n' +
        '- Automated CI/CD testing and deployment pipelines (GitHub Actions).\n' +
        '- Relational database schema design and SQL query optimization.',
      initialReviewPrompt: DEFAULT_REVIEW_PROMPT,
      masterResume: {
        id: 'master-resume',
        title: 'Master Resume — Thin-Resume Undergrad',
        contact: {
          fullName: 'Maya Patel',
          email: 'maya.patel@example.com',
          phone: '(555) 742-8891',
          location: 'Newark, DE',
          links: ['github.com/mayapatel', 'linkedin.com/in/mayapatel'],
        },
        sections: [
          {
            id: 'sec-summary',
            category: 'summary',
            heading: 'Professional Summary',
            layout: 'prose',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-summary-1',
                title: 'Summary',
                bullets: [
                  {
                    id: 'bul-summary-1',
                    text:
                      'Senior Computer Science undergraduate with backend internship experience in ' +
                      'Python and SQL.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-experience',
            category: 'experience',
            heading: 'Experience',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-exp-1',
                title: 'Software Development Intern',
                subtitle: 'CivicData Partners',
                dateRange: 'Jun 2025 – Aug 2025',
                bullets: [
                  {
                    id: 'bul-exp-1',
                    text: 'Created Python Flask API endpoints and PostgreSQL queries for internal reporting.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-projects',
            category: 'projects',
            heading: 'Projects',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-proj-1',
                title: 'StudyGroup Scheduler',
                subtitle: 'Capstone Class Project · Python · SQLite',
                dateRange: 'Fall 2025',
                bullets: [
                  {
                    id: 'bul-proj-1',
                    text: 'Implemented user authentication and room-booking endpoints for a 4-person course project.',
                    isGapPlaceholder: false,
                  },
                ],
              },
              {
                id: 'item-proj-2',
                title: 'EcoRoute Hackathon Finder',
                subtitle: 'Hackathon Project · TypeScript',
                dateRange: 'Spring 2026',
                bullets: [
                  {
                    id: 'bul-proj-2',
                    text: 'Built a Node.js route-scoring service consuming public bike-share APIs.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-skills',
            category: 'skills',
            heading: 'Technical Skills',
            layout: 'skill_groups',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-skills-1',
                title: 'Languages & Data',
                bullets: [
                  {
                    id: 'bul-skills-1',
                    text: 'Python, TypeScript, Node.js, PostgreSQL, SQLite, Git',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-education',
            category: 'education',
            heading: 'Education',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-edu-1',
                title: 'B.S. in Computer Science',
                subtitle: 'University of Delaware',
                dateRange: 'Expected May 2027',
                bullets: [
                  {
                    id: 'bul-edu-1',
                    text: 'Coursework: Database Systems, Web Engineering, Algorithms',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
        ],
        gaps: [],
        updatedAt: timestamp,
      },
    },
    {
      id: 'career-switcher-it-qa',
      label: 'Persona 3 (Career Switcher: IT/QA → SWE)',
      shortTag: 'Persona 3',
      summary:
        'Experienced IT support and QA specialist transitioning to Software Engineering—qualified but using outdated IT/QA terminology instead of SWE terms.',
      targetCompany: 'Northstar FinTech',
      targetRoleTitle: 'Early-Career Software Engineer (Platform & Reliability)',
      jobDescriptionText:
        'Northstar FinTech — Early-Career Software Engineer (Platform & Reliability)\n' +
        'Responsibilities:\n' +
        '- Design and maintain automated end-to-end test suites and TypeScript/Python tooling.\n' +
        '- Build internal observability scripts, incident triage workflows, and CI regression gates.\n' +
        '- Collaborate with product engineers to diagnose root causes across REST APIs and SQL stores.',
      initialReviewPrompt: DEFAULT_REVIEW_PROMPT,
      masterResume: {
        id: 'master-resume',
        title: 'Master Resume — Career Switcher',
        contact: {
          fullName: 'Devon Brooks',
          email: 'devon.brooks@example.com',
          phone: '(555) 609-2214',
          location: 'Baltimore, MD',
          links: ['github.com/devonbrooks', 'linkedin.com/in/devonbrooks'],
        },
        sections: [
          {
            id: 'sec-summary',
            category: 'summary',
            heading: 'Professional Summary',
            layout: 'prose',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-summary-1',
                title: 'Summary',
                bullets: [
                  {
                    id: 'bul-summary-1',
                    text:
                      'Detail-oriented IT Support and QA Analyst with 4 years of ticket resolution, ' +
                      'manual regression testing, and internal scripting experience.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-experience',
            category: 'experience',
            heading: 'Experience',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-exp-1',
                title: 'Quality Assurance Analyst',
                subtitle: 'HarborHealth Portal',
                dateRange: 'Mar 2024 – Present',
                bullets: [
                  {
                    id: 'bul-exp-1',
                    text:
                      'Executed weekly regression checklists and wrote Python scripts to verify ' +
                      'patient-portal web forms and SQL database records.',
                    isGapPlaceholder: false,
                  },
                  {
                    id: 'bul-exp-2',
                    text:
                      'Logged Jira defect tickets with HTTP network logs and reproduction steps for ' +
                      'backend developers.',
                    isGapPlaceholder: false,
                  },
                ],
              },
              {
                id: 'item-exp-2',
                title: 'Tier 2 IT Helpdesk Technician',
                subtitle: 'Chesapeake Logistics',
                dateRange: 'Jan 2022 – Feb 2024',
                bullets: [
                  {
                    id: 'bul-exp-3',
                    text:
                      'Troubleshot user workstation issues and maintained PowerShell/Python batch ' +
                      'scripts that automated user account provisioning.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-skills',
            category: 'skills',
            heading: 'Technical Skills',
            layout: 'skill_groups',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-skills-1',
                title: 'QA & Scripting Tools',
                bullets: [
                  {
                    id: 'bul-skills-1',
                    text: 'Python, SQL, Jira, Postman, Chrome DevTools, Git',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-education',
            category: 'education',
            heading: 'Education',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-edu-1',
                title: 'B.S. in Information Technology',
                subtitle: 'Towson University',
                dateRange: '2021',
                bullets: [
                  {
                    id: 'bul-edu-1',
                    text: 'Focus: Systems Administration, Scripting, and Database Management',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
        ],
        gaps: [],
        updatedAt: timestamp,
      },
    },
    {
      id: 'last-minute-applicant',
      label: 'Last Minute Applicant',
      shortTag: 'Persona 4',
      summary:
        'Recent grad applying minutes before a deadline—already qualified on core stack but using academic phrasing that needs rapid keyword alignment.',
      targetCompany: 'Beacon Analytics',
      targetRoleTitle: 'Junior Full-Stack Software Developer (Closing Tonight)',
      jobDescriptionText:
        'Beacon Analytics — Junior Full-Stack Software Developer\n' +
        'Qualifications:\n' +
        '- Proficiency in React, TypeScript, Node.js/Express, and RESTful API integration.\n' +
        '- Experience building responsive dashboards and persisting structured state in SQL/NoSQL.\n' +
        '- Familiarity with automated unit/integration testing (Vitest or Jest) and Git workflows.',
      initialReviewPrompt: DEFAULT_REVIEW_PROMPT,
      masterResume: {
        id: 'master-resume',
        title: 'Master Resume — Last Minute Applicant',
        contact: {
          fullName: 'Samira Chen',
          email: 'samira.chen@example.com',
          phone: '(555) 884-1039',
          location: 'Boston, MA',
          links: ['github.com/samirachen', 'linkedin.com/in/samirachen'],
        },
        sections: [
          {
            id: 'sec-summary',
            category: 'summary',
            heading: 'Professional Summary',
            layout: 'prose',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-summary-1',
                title: 'Summary',
                bullets: [
                  {
                    id: 'bul-summary-1',
                    text:
                      'Recent Computer Information Systems graduate with coursework and lab projects ' +
                      'building browser interfaces and web server modules.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-experience',
            category: 'experience',
            heading: 'Experience',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-exp-1',
                title: 'Undergraduate Web Lab Assistant',
                subtitle: 'State University CIS Department',
                dateRange: 'Sep 2025 – May 2026',
                bullets: [
                  {
                    id: 'bul-exp-1',
                    text:
                      'Maintained department grade-charting pages in React and TypeScript and wrote ' +
                      'Express routes backed by PostgreSQL.',
                    isGapPlaceholder: false,
                  },
                  {
                    id: 'bul-exp-2',
                    text:
                      'Verified assignment starter code with Vitest suites and reviewed student Git ' +
                      'pull requests.',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-skills',
            category: 'skills',
            heading: 'Technical Skills',
            layout: 'skill_groups',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-skills-1',
                title: 'Web Technologies',
                bullets: [
                  {
                    id: 'bul-skills-1',
                    text: 'TypeScript, React, Node.js, Express, PostgreSQL, Vitest, Git',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
          {
            id: 'sec-education',
            category: 'education',
            heading: 'Education',
            layout: 'entries',
            visible: true,
            isCustom: false,
            items: [
              {
                id: 'item-edu-1',
                title: 'B.S. in Computer Information Systems',
                subtitle: 'Boston State University',
                dateRange: 'May 2026',
                bullets: [
                  {
                    id: 'bul-edu-1',
                    text: 'GPA: 3.8/4.0 · Dean’s List',
                    isGapPlaceholder: false,
                  },
                ],
              },
            ],
          },
        ],
        gaps: [],
        updatedAt: timestamp,
      },
    },
  ];
}
