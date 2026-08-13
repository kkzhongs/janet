import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface WorkflowNode {
  id: string;
  type: "trigger" | "ai" | "condition" | "action" | "end";
  label: string;
  config: Record<string, unknown>;
  position: { x: number; y: number };
}

export interface WorkflowEdge {
  id: string;
  source: string;
  target: string;
  label?: string;
}

export interface Workflow {
  id: string;
  name: string;
  description: string;
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
  createdAt: number;
  updatedAt: number;
  active: boolean;
}

export type WorkflowTemplate = "system_info" | "draft_confirmation" | "ai_decision";

interface WorkflowState {
  workflows: Workflow[];

  // Actions
  createWorkflow: (name: string, description: string, template?: WorkflowTemplate) => string;
  updateWorkflow: (id: string, updates: Partial<Workflow>) => void;
  deleteWorkflow: (id: string) => void;
  addNode: (workflowId: string, node: Omit<WorkflowNode, "id">) => void;
  removeNode: (workflowId: string, nodeId: string) => void;
  addEdge: (workflowId: string, edge: Omit<WorkflowEdge, "id">) => void;
  toggleWorkflow: (id: string) => void;
}

export const useWorkflowStore = create<WorkflowState>()(
  persist(
    (set, _get) => ({
      workflows: [],

      createWorkflow: (name, description, template = "system_info") => {
        const createdAt = Date.now();
        const id = `wf-${createdAt}`;
        const isDraftConfirmation = template === "draft_confirmation";
        if (template === "ai_decision") {
          const workflow: Workflow = {
            id, name, description, createdAt, updatedAt: createdAt, active: false,
            nodes: [
              { id: "start", type: "trigger", label: "开始", config: {}, position: { x: 100, y: 100 } },
              { id: "decision", type: "ai", label: "AI 判断", config: { mode: "boolean", outputKey: "approved", prompt: "根据当前上下文判断是否通过。" }, position: { x: 280, y: 100 } },
              { id: "condition", type: "condition", label: "是否通过", config: { contextKey: "approved" }, position: { x: 460, y: 100 } },
              { id: "true-end", type: "end", label: "通过", config: {}, position: { x: 640, y: 50 } },
              { id: "false-end", type: "end", label: "未通过", config: {}, position: { x: 640, y: 170 } },
            ],
            edges: [
              { id: "edge-start-decision", source: "start", target: "decision" },
              { id: "edge-decision-condition", source: "decision", target: "condition" },
              { id: "edge-condition-true", source: "condition", target: "true-end", label: "true" },
              { id: "edge-condition-false", source: "condition", target: "false-end", label: "false" },
            ],
          };
          set((state) => ({ workflows: [...state.workflows, workflow] }));
          return id;
        }
        const actionId = isDraftConfirmation ? "write-draft" : "system-info";
        const actionLabel = isDraftConfirmation ? "创建需确认的草稿" : "查看系统信息";
        const workflow: Workflow = {
          id,
          name,
          description,
          nodes: [
            {
              id: "start",
              type: "trigger",
              label: "开始",
              config: {},
              position: { x: 100, y: 100 },
            },
            {
              id: actionId,
              type: "action",
              label: actionLabel,
              config: isDraftConfirmation
                ? {
                    toolName: "write_draft",
                    args: {
                      path: `$workspace\\workflow-draft-${createdAt}.md`,
                      content: "由 Janet 工作流创建的草稿。",
                    },
                  }
                : { toolName: "system_info", args: {} },
              position: { x: 280, y: 100 },
            },
            {
              id: "end",
              type: "end",
              label: "结束",
              config: {},
              position: { x: 460, y: 100 },
            },
          ],
          edges: [
            { id: `edge-start-${actionId}`, source: "start", target: actionId },
            { id: `edge-${actionId}-end`, source: actionId, target: "end" },
          ],
          createdAt,
          updatedAt: createdAt,
          active: false,
        };
        set((state) => ({ workflows: [...state.workflows, workflow] }));
        return id;
      },

      updateWorkflow: (id, updates) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === id ? { ...w, ...updates, updatedAt: Date.now() } : w
          ),
        })),

      deleteWorkflow: (id) =>
        set((state) => ({
          workflows: state.workflows.filter((w) => w.id !== id),
        })),

      addNode: (workflowId, node) => {
        const newNode: WorkflowNode = {
          ...node,
          id: `node-${Date.now()}`,
        };
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? { ...w, nodes: [...w.nodes, newNode] }
              : w
          ),
        }));
      },

      removeNode: (workflowId, nodeId) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? {
                  ...w,
                  nodes: w.nodes.filter((n) => n.id !== nodeId),
                  edges: w.edges.filter(
                    (e) => e.source !== nodeId && e.target !== nodeId
                  ),
                }
              : w
          ),
        })),

      addEdge: (workflowId, edge) => {
        const newEdge: WorkflowEdge = {
          ...edge,
          id: `edge-${Date.now()}`,
        };
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === workflowId
              ? { ...w, edges: [...w.edges, newEdge] }
              : w
          ),
        }));
      },

      toggleWorkflow: (id) =>
        set((state) => ({
          workflows: state.workflows.map((w) =>
            w.id === id ? { ...w, active: !w.active } : w
          ),
        })),
    }),
    {
      name: "janet-workflows",
    }
  )
);
