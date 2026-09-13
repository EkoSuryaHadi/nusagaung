"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";

interface LineageNode {
  id: string;
  layer: string;
  tableName: string;
  displayName: string;
  rowsCount: number;
  qualityScore: number | null;
}

interface LineageEdge {
  id: string;
  source: string;
  target: string;
  pipelineId: number | null;
  transform: any;
}

const LAYER_COLORS: Record<string, string> = {
  BRONZE: "bg-amber-100 border-amber-500",
  SILVER: "bg-slate-100 border-slate-500",
  GOLD: "bg-yellow-100 border-yellow-500",
};

export default function LineagePage() {
  const router = useRouter();
  const [nodes, setNodes] = useState<LineageNode[]>([]);
  const [edges, setEdges] = useState<LineageEdge[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<LineageNode | null>(null);
  const [impactAnalysis, setImpactAnalysis] = useState<any>(null);

  useEffect(() => {
    fetchLineage();
  }, []);

  async function fetchLineage() {
    try {
      const res = await fetch("/api/lineage");
      const data = await res.json();
      setNodes(data.nodes);
      setEdges(data.edges);
    } catch (error) {
      console.error("Failed to fetch lineage:", error);
    } finally {
      setLoading(false);
    }
  }

  async function analyzeImpact(node: LineageNode) {
    setSelectedNode(node);
    try {
      const [layer, tableName] = node.id.split(":");
      const res = await fetch(`/api/lineage/impact?layer=${layer}&table=${tableName}`);
      const data = await res.json();
      setImpactAnalysis(data);
    } catch (error) {
      console.error("Failed to analyze impact:", error);
    }
  }

  if (loading) {
    return (
      <div className="p-8">
        <div className="animate-pulse">Loading lineage graph...</div>
      </div>
    );
  }

  // Group nodes by layer
  const nodesByLayer = nodes.reduce(
    (acc, node) => {
      if (!acc[node.layer]) acc[node.layer] = [];
      acc[node.layer].push(node);
      return acc;
    },
    {} as Record<string, LineageNode[]>
  );

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Data Lineage</h1>
        <p className="text-gray-600 mt-1">
          Visualisasi hubungan dan aliran data antar tabel di lakehouse
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Graph View */}
        <div className="lg:col-span-2 bg-white rounded-lg border p-6">
          <div className="flex items-center gap-4 mb-6">
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded bg-amber-200 border border-amber-500"></div>
              <span className="text-sm">Bronze</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded bg-slate-200 border border-slate-500"></div>
              <span className="text-sm">Silver</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="w-4 h-4 rounded bg-yellow-200 border border-yellow-500"></div>
              <span className="text-sm">Gold</span>
            </div>
          </div>

          <div className="space-y-8">
            {["BRONZE", "SILVER", "GOLD"].map((layer) => (
              <div key={layer}>
                <h3 className="text-sm font-semibold text-gray-500 mb-3 uppercase">
                  {layer} Layer
                </h3>
                <div className="flex flex-wrap gap-3">
                  {nodesByLayer[layer]?.map((node) => (
                    <button
                      key={node.id}
                      onClick={() => analyzeImpact(node)}
                      className={`p-3 rounded-lg border-2 ${
                        LAYER_COLORS[layer]
                      } hover:shadow-md transition-shadow text-left min-w-[200px] ${
                        selectedNode?.id === node.id ? "ring-2 ring-blue-500" : ""
                      }`}
                    >
                      <div className="font-medium">{node.displayName}</div>
                      <div className="text-xs text-gray-500 mt-1">
                        {node.rowsCount.toLocaleString()} rows
                        {node.qualityScore && (
                          <span className="ml-2">
                            • {node.qualityScore.toFixed(0)}% quality
                          </span>
                        )}
                      </div>
                    </button>
                  ))}
                  {(!nodesByLayer[layer] || nodesByLayer[layer].length === 0) && (
                    <div className="text-gray-400 text-sm">No tables</div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Edge connections info */}
          {edges.length > 0 && (
            <div className="mt-8 pt-6 border-t">
              <h3 className="text-sm font-semibold text-gray-500 mb-3">
                Data Flows ({edges.length})
              </h3>
              <div className="space-y-2 text-sm">
                {edges.slice(0, 10).map((edge) => (
                  <div key={edge.id} className="flex items-center gap-2 text-gray-600">
                    <span className="font-mono text-xs">{edge.source}</span>
                    <span>→</span>
                    <span className="font-mono text-xs">{edge.target}</span>
                    {edge.pipelineId && (
                      <span className="text-xs bg-gray-100 px-2 py-0.5 rounded">
                        Pipeline #{edge.pipelineId}
                      </span>
                    )}
                  </div>
                ))}
                {edges.length > 10 && (
                  <div className="text-gray-400">...and {edges.length - 10} more</div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Impact Analysis Panel */}
        <div className="bg-white rounded-lg border p-6">
          <h2 className="text-lg font-semibold mb-4">Impact Analysis</h2>

          {selectedNode ? (
            impactAnalysis ? (
              <div className="space-y-6">
                <div>
                  <div className="text-sm text-gray-500 mb-1">Selected Table</div>
                  <div className="font-medium">
                    {selectedNode.displayName}
                    <span className="ml-2 text-xs text-gray-400">
                      ({selectedNode.layer})
                    </span>
                  </div>
                </div>

                <div>
                  <div className="text-sm text-gray-500 mb-2">
                    Downstream Impact ({impactAnalysis.impactCount} tables)
                  </div>
                  {impactAnalysis.downstream.length > 0 ? (
                    <div className="space-y-2">
                      {impactAnalysis.downstream.map((d: any, i: number) => (
                        <div
                          key={i}
                          className="text-sm p-2 bg-red-50 rounded border border-red-200"
                        >
                          <div className="font-medium">{d.tableName}</div>
                          <div className="text-xs text-gray-500">
                            {d.layer} • Path: {d.path.join(" → ")}
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-gray-400">
                      No downstream dependencies
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-sm text-gray-500 mb-2">
                    Upstream Sources ({impactAnalysis.upstream.length} tables)
                  </div>
                  {impactAnalysis.upstream.length > 0 ? (
                    <div className="space-y-2">
                      {impactAnalysis.upstream.map((u: any, i: number) => (
                        <div
                          key={i}
                          className="text-sm p-2 bg-blue-50 rounded border border-blue-200"
                        >
                          <div className="font-medium">{u.tableName}</div>
                          <div className="text-xs text-gray-500">{u.layer}</div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-sm text-gray-400">
                      No upstream sources
                    </div>
                  )}
                </div>

                {impactAnalysis.impactCount > 0 && (
                  <div className="p-3 bg-orange-50 rounded border border-orange-200 text-sm">
                    ⚠️ Deleting this table will affect {impactAnalysis.impactCount}{" "}
                    downstream table(s)
                  </div>
                )}
              </div>
            ) : (
              <div className="text-gray-400">Loading impact analysis...</div>
            )
          ) : (
            <div className="text-gray-400">
              Click on a table to see its impact analysis
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
