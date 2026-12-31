import { Match, Template } from 'aws-cdk-lib/assertions';
import { LambdaFunction, SnsTopic } from 'aws-cdk-lib/aws-events-targets';
import { Code, Function, Runtime } from 'aws-cdk-lib/aws-lambda';
import { Topic } from 'aws-cdk-lib/aws-sns';
import {
  EcsFargateTaskTerminationAlertInput,
  EcsFargateTaskTerminationDetectionEventRule,
} from '../src';
import { CLUSTER_ARN } from './fixtures/constants';
import { createStack } from './fixtures/synthesize';

/**
 * Input paths the formatted alerts read from an ECS task state change.
 */
const ALERT_INPUT_PATHS = {
  'detail-clusterArn': '$.detail.clusterArn',
  'detail-group': '$.detail.group',
  'detail-taskDefinitionArn': '$.detail.taskDefinitionArn',
  'detail-stopCode': '$.detail.stopCode',
  'detail-stoppedReason': '$.detail.stoppedReason',
  'detail-containers-0--name': '$.detail.containers[0].name',
  'detail-containers-0--exitCode': '$.detail.containers[0].exitCode',
  'detail-taskArn': '$.detail.taskArn',
  'region': '$.region',
};

describe('alert targets', () => {
  it('should send formatted text to SNS', () => {
    const stack = createStack();
    const topic = new Topic(stack, 'Topic');
    const rule = new EcsFargateTaskTerminationDetectionEventRule(stack, 'Rule', {
      clusterArn: CLUSTER_ARN,
    });
    rule.addSNSTarget(topic);

    Template.fromStack(stack).hasResourceProperties('AWS::Events::Rule', {
      Targets: Match.arrayWith([
        Match.objectLike({
          InputTransformer: {
            InputPathsMap: ALERT_INPUT_PATHS,
            InputTemplate: Match.stringLikeRegexp('ECS Fargate task failed'),
          },
        }),
      ]),
    });
  });

  it('should put a custom alertMessage on the SNS text', () => {
    const stack = createStack();
    const topic = new Topic(stack, 'Topic');
    const rule = new EcsFargateTaskTerminationDetectionEventRule(stack, 'Rule', {
      clusterArn: CLUSTER_ARN,
      alertMessage: 'Checkout task failed',
    });
    rule.addSNSTarget(topic);

    Template.fromStack(stack).hasResourceProperties('AWS::Events::Rule', {
      Targets: Match.arrayWith([
        Match.objectLike({
          InputTransformer: {
            InputTemplate: Match.stringLikeRegexp('Checkout task failed'),
          },
        }),
      ]),
    });
  });

  it('should send a Chatbot custom notification to SNS', () => {
    const stack = createStack();
    const topic = new Topic(stack, 'Topic');
    const rule = new EcsFargateTaskTerminationDetectionEventRule(stack, 'Rule', {
      clusterArn: CLUSTER_ARN,
    });
    rule.addChatbotTarget(topic);

    Template.fromStack(stack).hasResourceProperties('AWS::Events::Rule', {
      Targets: Match.arrayWith([
        Match.objectLike({
          InputTransformer: {
            InputPathsMap: ALERT_INPUT_PATHS,
            InputTemplate: Match.stringLikeRegexp('"source":"custom"'),
          },
        }),
      ]),
    });
  });

  it('should send the JSON alert object to Lambda', () => {
    const stack = createStack();
    const handler = new Function(stack, 'Handler', {
      runtime: Runtime.NODEJS_20_X,
      handler: 'index.handler',
      code: Code.fromInline('exports.handler = async () => undefined;'),
    });
    const rule = new EcsFargateTaskTerminationDetectionEventRule(stack, 'Rule', {
      clusterArn: CLUSTER_ARN,
    });
    rule.addTarget(new LambdaFunction(handler, {
      event: rule.alertJsonInput(),
    }));

    Template.fromStack(stack).hasResourceProperties('AWS::Events::Rule', {
      Targets: Match.arrayWith([
        Match.objectLike({
          InputTransformer: {
            InputPathsMap: ALERT_INPUT_PATHS,
            InputTemplate: Match.stringLikeRegexp('"alertMessage":"ECS Fargate task failed"'),
          },
        }),
      ]),
    });
  });

  it('should keep the full event when addTarget is used', () => {
    const stack = createStack();
    const topic = new Topic(stack, 'Topic');
    const rule = new EcsFargateTaskTerminationDetectionEventRule(stack, 'Rule', {
      clusterArn: CLUSTER_ARN,
    });
    rule.addTarget(new SnsTopic(topic));

    const rules = Template.fromStack(stack).findResources('AWS::Events::Rule');
    const ruleResource = Object.values(rules)[0] as {
      Properties: { Targets: Array<Record<string, unknown>> };
    };

    expect(ruleResource.Properties.Targets[0].InputTransformer).toBeUndefined();
    expect(ruleResource.Properties.Targets[0].Input).toBeUndefined();
  });

  it('should throw when alertMessage is empty', () => {
    expect(() => {
      new EcsFargateTaskTerminationDetectionEventRule(createStack(), 'Rule', {
        clusterArn: CLUSTER_ARN,
        alertMessage: '',
      });
    }).toThrow('alertMessage must not be empty.');
  });

  it.each([
    ['forText', EcsFargateTaskTerminationAlertInput.forText],
    ['forJson', EcsFargateTaskTerminationAlertInput.forJson],
    ['forChatbot', EcsFargateTaskTerminationAlertInput.forChatbot],
  ] as const)('should throw when %s receives an empty alertMessage', (_name, factory) => {
    expect(() => {
      factory({ alertMessage: '' });
    }).toThrow('alertMessage must not be empty.');
  });

  it('should document the default alert heading', () => {
    expect(EcsFargateTaskTerminationAlertInput.DEFAULT_ALERT_MESSAGE).toBe('ECS Fargate task failed');
  });
});
