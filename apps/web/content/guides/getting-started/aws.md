---
title: Host a Trackmania server on Amazon Lightsail or EC2
description: Choose between Lightsail and EC2 for your Trackmania server, create a limited AWS access key, pick a region and set EC2 schedules.
category: getting-started
order: 6
updated: 2026-12-13
keywords:
  [aws trackmania server, amazon lightsail trackmania, ec2 trackmania server]
related: [create-a-server, trackmania-server-hosting, troubleshooting]
---

At the end of this guide your AWS account is connected to TMControlPanel and runs a Trackmania server on Lightsail or EC2.

You need:

- An AWS account with a payment method.
- A [dedicated server login](/guides/getting-started/dedicated-server-login).
- Permission to create cloud projects in the panel (`hetzner:create`; the name covers all providers).

AWS bills you directly.

## Lightsail or EC2?

| Question                | Amazon Lightsail             | Amazon EC2                               |
| ----------------------- | ---------------------------- | ---------------------------------------- |
| Billing                 | Fixed monthly price per plan | Per second while the machine runs        |
| A stopped machine costs | The full plan price          | Only its disk and address                |
| Traffic                 | Bundled in the plan          | About $0.09 per GB beyond 100 GB a month |
| Schedules and idle stop | No                           | Yes                                      |
| Best for                | A server that is always on   | Match days and events                    |

Pick **Lightsail** for a server that runs all the time: the price is predictable. Pick **EC2** when the server runs a few hours a week and can be off in between. A busy EC2 machine that never stops can cost more than Lightsail, because EC2 bills traffic separately.

## Create an access key

Use an IAM user that can do only what the panel needs.

1. In the AWS console, open **IAM > Policies > Create policy** and switch to **JSON**.
2. Paste the policy for your service: [Lightsail policy](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/cloud-providers.md#lightsail-iam-policy) or [EC2 policy](https://github.com/tmservers/tmcontrolpanel/blob/master/docs/cloud-providers.md#ec2-iam-policy). Name it, for example `tmcontrolpanel-ec2`.
3. Open **IAM > Users > Create user**. Leave console access off.
4. Choose **Attach policies directly** and select your policy.
5. Open the user, then **Security credentials > Create access key**, and choose **Application running outside AWS**.
6. Copy the access key ID and the secret access key.

> [!WARNING]
> The EC2 key can stop or terminate any instance in the region, not only the ones the panel made. If the account runs other workloads, use a separate AWS account for the panel.

## Add the project

1. In the panel, go to **Admin > Cloud** and choose **Add Project**.
2. Set **Provider** to **Amazon Lightsail** or **Amazon EC2**.
3. Enter a **Project Name**.
4. Choose a **Region** close to your players.
5. Paste the **Access key ID** and **Secret access key**.
6. Choose **Add Project**.

The panel checks the key with AWS when you save and stores the secret encrypted. If the check fails with an authorization error, the policy is missing an action or is not attached to the user.

### Regions

A project is bound to one region. Both services offer regions in the US, Canada, Europe and Asia Pacific, for example `eu-central-1` (Frankfurt), `eu-west-2` (London), `us-east-1` (N. Virginia) and `ap-southeast-2` (Sydney). EC2 adds a few, such as São Paulo and Milan.

For a second region, open the project's menu under **Admin > Cloud** and choose **Duplicate project**. You do not have to enter the secret again.

## Create the server

1. Open the project and choose **Create server**.
2. Enter a **Server name** (lowercase letters, digits, dashes and dots).
3. Choose a **Location** and a **Plan**.
4. Enter the **Server login**, **Server password** and optionally a **Room password**.
5. Choose a **Server controller** if you want one.
6. Choose **Create server**.

The panel creates the machine with a fixed public address, installs the Trackmania server and opens the ports. On EC2 it uses the region's default VPC, so that VPC must exist.

Once the project exists, it also shows up in **Quick setup**.

## Choosing a plan

The panel hides plans below 2 GB of RAM and ARM plans.

On EC2, `t3` and `t3a` plans are burstable and launched with standard CPU credits. A server that stays busy is slowed down rather than charged extra. For busy servers, pick `c6a`, `c7a` or a `flex` plan.

New AWS accounts on the free plan can only launch free-tier types. Of the panel's plans those are `t3.small`, `c7i-flex.large` and `m7i-flex.large`. Upgrade the account to use others.

## Costs to remember

As checked on 13 December 2026, approximately:

- Lightsail Linux plans with a public IPv4 address start at $12 a month for 2 GB and $24 for 4 GB ([Lightsail pricing](https://aws.amazon.com/lightsail/pricing/)). Some Asia Pacific and South American regions include less traffic.
- On EC2, the Elastic IP costs about $3.65 a month and the 20 GB disk about $1.60 a month, also while the machine is stopped. The instance price is shown when you create the server.

## Schedules and idle stop (EC2)

Open the machine's menu on the project page and choose **Schedule**. This needs admin rights on the project or permission to manage its servers.

- **Windows** are the days and times the machine should run, in a time zone you pick.
- **Idle auto-stop** stops the machine after 15 to 1440 minutes without players. Spectators count as players.

A schedule acts only at the start and end of a window. If you start or stop the machine by hand, that holds until the next boundary. Starts and stops can be up to a minute late. The servers reconnect by themselves when the machine boots.

## Delete a server

Delete machines you no longer use. The panel then removes the instance, its address, its key pair and, on EC2, its security group. Everything on the machine is lost.
