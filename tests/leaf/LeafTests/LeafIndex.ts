/**
 * LeafIndex
 *
 * Registers the Table Turn LEAF scenarios with LEAF's scenario manager. Attach
 * this component to one enabled scene object (a root object named "LeafIndex",
 * no inputs to wire). The scenario components themselves are never placed in
 * the scene: LEAF creates each one when it is run.
 *
 * dc1 to dc5 map one to one onto the five done criteria in
 * devpost/design-brief.md. reach_ik_table_controls is a supplementary
 * reachability check and is not a done criterion.
 */

import {scenariosIndex} from "Leaf.lspkg/Scenarios/decorator/ScenarioIndexDecorator"
import {ScenarioMetadata} from "Leaf.lspkg/Scenarios/scenario/ScenarioMetadata"
import {Dc1StartGameScenario} from "./Dc1StartGameScenario"
import {Dc2NextTurnAndRoundScenario} from "./Dc2NextTurnAndRoundScenario"
import {Dc3ScoreAndSeatSelectScenario} from "./Dc3ScoreAndSeatSelectScenario"
import {Dc4UndoScenario} from "./Dc4UndoScenario"
import {Dc5AmberRedChimeScenario} from "./Dc5AmberRedChimeScenario"
import {ReachIkTableControlsScenario} from "./ReachIkTableControlsScenario"

@component
export class LeafIndex extends BaseScriptComponent {
  @scenariosIndex
  static scenariosIndex: ScenarioMetadata[] = [
    {
      id: "dc1_start_game",
      typename: Dc1StartGameScenario.getTypeName() as ScenarioMetadata["typename"]
    },
    {
      id: "dc2_next_turn_and_round",
      typename: Dc2NextTurnAndRoundScenario.getTypeName() as ScenarioMetadata["typename"]
    },
    {
      id: "dc3_score_and_seat_select",
      typename: Dc3ScoreAndSeatSelectScenario.getTypeName() as ScenarioMetadata["typename"]
    },
    {
      id: "dc4_undo",
      typename: Dc4UndoScenario.getTypeName() as ScenarioMetadata["typename"]
    },
    {
      id: "dc5_amber_red_chime",
      typename: Dc5AmberRedChimeScenario.getTypeName() as ScenarioMetadata["typename"]
    },
    {
      id: "reach_ik_table_controls",
      typename: ReachIkTableControlsScenario.getTypeName() as ScenarioMetadata["typename"]
    }
  ]
}
