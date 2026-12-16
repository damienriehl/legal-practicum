/* Generated from data/demo/halvard-sample.json by tools/build_site.py. */
window.SonstengDemoSample = {
  "hours_log": {
    "schema_version": 1,
    "learner_id": "sample-01",
    "offering_id": "practicum-sample",
    "week": {
      "start": "2026-10-05",
      "end": "2026-10-11"
    },
    "entries": [
      {
        "id": "sample-hours-1",
        "date": "2026-10-05",
        "project": "Legal Practicum",
        "matter": "Halvard DWI",
        "activity": "Client interview",
        "worked_hours": 1,
        "billable_hours": 0.5,
        "class_time": true,
        "narrative": "Prepared questions and interviewed the simulated client."
      },
      {
        "id": "sample-hours-2",
        "date": "2026-10-07",
        "project": "Legal Practicum",
        "matter": "Halvard DWI",
        "activity": "Case analysis",
        "worked_hours": 2,
        "billable_hours": 1.5,
        "class_time": false,
        "narrative": "Reviewed the packet and drafted the memo excerpt."
      },
      {
        "id": "sample-hours-3",
        "date": "2026-10-09",
        "project": "Legal Practicum",
        "matter": "Halvard DWI",
        "activity": "Revision",
        "worked_hours": 1,
        "billable_hours": 0.5,
        "class_time": false,
        "narrative": "Used the feedback to reorder the issues and identify next steps."
      }
    ],
    "contribution_log": [
      {
        "id": "sample-contribution-1",
        "deliverable_id": "sample-halvard-memo",
        "deliverable_title": "Halvard memo excerpt",
        "contribution_date": "2026-10-09",
        "contribution_type": "Revision",
        "description": "Reframed the issues and checked them against the exhibits.",
        "related_entry_ids": [
          "sample-hours-2",
          "sample-hours-3"
        ]
      }
    ]
  },
  "practice_record": {
    "schema_version": 1,
    "entries": [
      {
        "date": "2026-10-05",
        "matter_id": "m05",
        "matter_title": "Halvard DWI",
        "activity": "interview",
        "scores": [
          {
            "area": "rapport_opening",
            "earned": 8,
            "possible": 10
          },
          {
            "area": "listening_t_funnel",
            "earned": 7,
            "possible": 10
          },
          {
            "area": "understanding_goals",
            "earned": 8,
            "possible": 10
          },
          {
            "area": "explanation_next_steps",
            "earned": 6,
            "possible": 10
          },
          {
            "area": "overall_confidence",
            "earned": 8,
            "possible": 10
          },
          {
            "area": "ethics",
            "earned": 1,
            "possible": 2
          }
        ]
      },
      {
        "date": "2026-10-07",
        "matter_id": "m05",
        "matter_title": "Halvard DWI",
        "activity": "written critique",
        "scores": [
          {
            "area": "total",
            "earned": 9,
            "possible": 14
          }
        ]
      },
      {
        "date": "2026-10-09",
        "matter_id": "m05",
        "matter_title": "Halvard DWI",
        "activity": "written critique",
        "scores": [
          {
            "area": "total",
            "earned": 12,
            "possible": 14
          }
        ]
      }
    ]
  }
};
