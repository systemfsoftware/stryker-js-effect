import Base
import ./LAWS.bend as Laws
import ./ProofTest.bend as ProofTest
import ./ProofMutant.bend as ProofMutant
import ./ProofCost.bend as ProofCost
import ./ProofPlan.bend as ProofPlan

def ProofReady() -> {True{} == True{} : Bool}:
  {==}
